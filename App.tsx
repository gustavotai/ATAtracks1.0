
import React, { useState, useEffect, useRef } from 'react';
import { Play, Square, Plus, Music, ListMusic, Edit, Trash2, Mic, Download, Check, X, Loader2, LogOut, User as UserIcon, Star, ListFilter, Save, UploadCloud } from 'lucide-react';
import { Song, Track, AppView, TrackEffects, User } from './types';
import { TrackChannel } from './components/TrackChannel';
import { CoverArtEditor } from './components/CoverArtEditor';
import { TrackFxModal } from './components/TrackFxModal';
import { LoginScreen } from './components/LoginScreen';
import { storageService } from './services/storageService';
import { createReverbImpulse, bufferToWav, unlockAudioContext } from './utils/audioUtils';

// Helper to create a unique ID
const uuid = () => Math.random().toString(36).substring(2, 9);

const App: React.FC = () => {
  // Auth State
  const [user, setUser] = useState<User | null>(null);

  // Data State
  const [songs, setSongs] = useState<Song[]>([]);
  const [currentSongId, setCurrentSongId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);
  const [currentView, setCurrentView] = useState<AppView>(AppView.LIBRARY);
  
  // UI States
  const [activeFxTrackId, setActiveFxTrackId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [editingTitle, setEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState('');
  const [showPlaylistMode, setShowPlaylistMode] = useState(false);

  // Audio Context Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const masterGainRef = useRef<GainNode | null>(null);
  const reverbBufferRef = useRef<AudioBuffer | null>(null);
  
  // Audio Nodes Map: TrackID -> { source, gain, pan, effects..., analyser }
  type TrackNodes = {
    source: AudioBufferSourceNode;
    gain: GainNode;
    pan: StereoPannerNode;
    eqLow: BiquadFilterNode;
    eqMid: BiquadFilterNode;
    eqHigh: BiquadFilterNode;
    reverbGain: GainNode;
    delayGain: GainNode;
    // Dynamic Routing Nodes
    stereoGain: GainNode;
    leftMonoGain: GainNode;
    rightMonoGain: GainNode;
    // Visuals
    analyser: AnalyserNode;
  };
  const activeNodesRef = useRef<Map<string, TrackNodes>>(new Map());
  
  // Refs for VU Meters UI
  const meterCanvasRefs = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const animationFrameRef = useRef<number>(0);

  // Session Ref to handle async race conditions
  const playbackSessionRef = useRef<number>(0);

  // Recorder Refs
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<number | null>(null);

  // Auto-Save Debounce Ref
  const autoSaveTimeoutRef = useRef<number | null>(null);

  // --- Auth & Init ---
  
  useEffect(() => {
    // Check for saved user session
    const savedUser = localStorage.getItem('sonic_user');
    if (savedUser) {
        const parsedUser = JSON.parse(savedUser);
        setUser(parsedUser);
        loadUserData(parsedUser.id);
    }
  }, []);

  const handleLogin = (username: string) => {
    const newUser: User = { id: username, name: username }; // Simple ID for local use
    setUser(newUser);
    localStorage.setItem('sonic_user', JSON.stringify(newUser));
    loadUserData(newUser.id);
  };

  const handleLogout = () => {
    stopAudio();
    setUser(null);
    setSongs([]);
    localStorage.removeItem('sonic_user');
  };

  const loadUserData = async (userId: string) => {
      setIsLoadingData(true);
      try {
          const loadedSongs = await storageService.getSongsByUser(userId);
          setSongs(loadedSongs);
      } catch (error) {
          console.error("Failed to load songs", error);
      } finally {
          setIsLoadingData(false);
      }
  };

  // --- Auto Save ---
  useEffect(() => {
    if (!user || songs.length === 0) return;

    // Clear existing timer
    if (autoSaveTimeoutRef.current) {
        window.clearTimeout(autoSaveTimeoutRef.current);
    }

    // Set new timer (Debounce 2s)
    autoSaveTimeoutRef.current = window.setTimeout(() => {
        songs.forEach(song => {
             storageService.saveSong(song).catch(err => console.error("Auto-save failed", err));
        });
    }, 2000);

    return () => {
        if (autoSaveTimeoutRef.current) window.clearTimeout(autoSaveTimeoutRef.current);
    };
  }, [songs, user]);

  // --- Meter Animation Loop ---
  useEffect(() => {
    const drawMeters = () => {
        if (!isPlaying || activeNodesRef.current.size === 0) {
             // Clear meters if stopped
             meterCanvasRefs.current.forEach((canvas) => {
                 const ctx = canvas.getContext('2d');
                 if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
             });
             return;
        }

        const dataArray = new Uint8Array(256); // Re-use potentially?

        activeNodesRef.current.forEach((nodes, trackId) => {
             const canvas = meterCanvasRefs.current.get(trackId);
             if (!canvas) return;
             
             const canvasCtx = canvas.getContext('2d');
             if (!canvasCtx) return;

             // Get Data
             nodes.analyser.getByteTimeDomainData(dataArray);

             // Calculate RMS (Volume)
             let sum = 0;
             for (let i = 0; i < dataArray.length; i++) {
                 const sample = (dataArray[i] - 128) / 128; // Normalize -1 to 1
                 sum += sample * sample;
             }
             const rms = Math.sqrt(sum / dataArray.length);
             
             // Amplify visualization slightly so normal audio looks "full"
             // Typically rms is 0.1 to 0.3 for mixed music. Max is 1.0.
             const gain = 2.5; 
             const heightPercent = Math.min(rms * gain, 1.0);
             
             const w = canvas.width;
             const h = canvas.height;
             
             canvasCtx.clearRect(0, 0, w, h);
             
             // Draw Meter Bar
             const barHeight = heightPercent * h;
             
             // Gradient
             const gradient = canvasCtx.createLinearGradient(0, h, 0, 0);
             gradient.addColorStop(0, '#10b981'); // Green
             gradient.addColorStop(0.6, '#f59e0b'); // Yellow
             gradient.addColorStop(0.9, '#ef4444'); // Red

             canvasCtx.fillStyle = gradient;
             canvasCtx.fillRect(0, h - barHeight, w, barHeight);
        });

        animationFrameRef.current = requestAnimationFrame(drawMeters);
    };

    if (isPlaying) {
        drawMeters();
    } else {
        cancelAnimationFrame(animationFrameRef.current);
        // Clean clear
        meterCanvasRefs.current.forEach((canvas) => {
            const ctx = canvas.getContext('2d');
            if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
        });
    }

    return () => cancelAnimationFrame(animationFrameRef.current);
  }, [isPlaying]);


  // Initialize Audio Context on user interaction
  const initAudioContext = () => {
    if (!audioContextRef.current) {
      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
          audioContextRef.current = new AudioContextClass();
          masterGainRef.current = audioContextRef.current.createGain();
          masterGainRef.current.connect(audioContextRef.current.destination);
          reverbBufferRef.current = createReverbImpulse(audioContextRef.current);
      } else {
          alert("Your browser does not support Web Audio API");
          return;
      }
    }
    if (audioContextRef.current) {
        unlockAudioContext(audioContextRef.current);
    }
  };

  const handleOpenMixer = (songId: string) => {
      initAudioContext();
      setCurrentSongId(songId);
      setCurrentView(AppView.MIXER);
  };

  const createSong = () => {
    if (!user) return;
    const newSong: Song = {
      id: uuid(),
      userId: user.id,
      title: `Project ${songs.length + 1}`,
      tracks: [],
      isFavorite: false,
      createdAt: Date.now()
    };
    setSongs([...songs, newSong]);
    initAudioContext();
    setCurrentSongId(newSong.id);
    setCurrentView(AppView.MIXER);
    storageService.saveSong(newSong);
  };

  const getCurrentSong = () => songs.find(s => s.id === currentSongId);

  const deleteProject = (e: React.MouseEvent, songId: string) => {
    e.stopPropagation();
    if (window.confirm("Are you sure you want to delete this project?")) {
        setSongs(prev => prev.filter(s => s.id !== songId));
        storageService.deleteSong(songId);
        if (currentSongId === songId) {
            stopAudio();
            setCurrentSongId(null);
            setCurrentView(AppView.LIBRARY);
        }
    }
  };

  const toggleFavorite = (e: React.MouseEvent, songId: string) => {
      e.stopPropagation();
      const song = songs.find(s => s.id === songId);
      if (song) {
          const updatedSong = { ...song, isFavorite: !song.isFavorite };
          setSongs(prev => prev.map(s => s.id === songId ? updatedSong : s));
          storageService.saveSong(updatedSong);
      }
  };

  // Backup & Restore
  const handleBackup = async () => {
    if(!user) return;
    setIsBackingUp(true);
    try {
      const json = await storageService.exportUserData(user.id);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `atatracks_backup_${new Date().toISOString().split('T')[0]}.json`;
      a.click();
      URL.revokeObjectURL(url);
    } catch(e) {
      console.error(e);
      alert("Backup failed. See console.");
    } finally {
      setIsBackingUp(false);
    }
  };

  const handleRestore = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if(!file || !user) return;
    
    if(!window.confirm("Restoring will overwrite current data. Continue?")) {
        e.target.value = '';
        return;
    }

    setIsLoadingData(true);
    const reader = new FileReader();
    reader.onload = async (ev) => {
        try {
            await storageService.importUserData(ev.target?.result as string);
            await loadUserData(user.id);
            alert("Restore complete!");
        } catch(err) {
            console.error(err);
            alert("Restore failed. Invalid file.");
        } finally {
            setIsLoadingData(false);
            e.target.value = '';
        }
    };
    reader.readAsText(file);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || !currentSongId) return;

    const currentSong = getCurrentSong();
    if (!currentSong) return;

    const newTracks: Track[] = [];

    for (let i = 0; i < files.length; i++) {
      newTracks.push({
        id: uuid(),
        name: files[i].name.split('.')[0].substring(0, 15),
        file: files[i],
        volume: 0.8,
        pan: 0,
        muted: false,
        solo: false,
        channelMode: 'stereo',
        effects: {
            eq: { low: 0, mid: 0, high: 0 },
            reverb: 0,
            delay: 0
        }
      });
    }

    const updatedSong = { ...currentSong, tracks: [...currentSong.tracks, ...newTracks] };
    setSongs(songs.map(s => s.id === currentSongId ? updatedSong : s));
    storageService.saveSong(updatedSong);
    e.target.value = '';
  };

  const prepareTrackBuffer = async (track: Track, context: BaseAudioContext): Promise<AudioBuffer> => {
    if (track.buffer && track.buffer.sampleRate === context.sampleRate) return track.buffer;
    try {
        const arrayBuffer = await track.file.arrayBuffer();
        const audioBuffer = await context.decodeAudioData(arrayBuffer);
        return audioBuffer;
    } catch (e) {
        console.error(`Failed to decode track ${track.name}`, e);
        throw new Error(`Failed to decode audio for track ${track.name}. Format might not be supported.`);
    }
  };

  const buildTrackGraph = (
      ctx: BaseAudioContext, 
      destination: AudioNode, 
      track: Track, 
      buffer: AudioBuffer,
      reverbImpulse: AudioBuffer | null
  ) => {
      const source = ctx.createBufferSource();
      source.buffer = buffer;

      // VU Meter Analyser
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;

      const splitter = ctx.createChannelSplitter(2);
      const stereoGain = ctx.createGain();
      const leftMonoGain = ctx.createGain();
      const rightMonoGain = ctx.createGain();

      source.connect(stereoGain);
      source.connect(splitter);
      splitter.connect(leftMonoGain, 0); 
      splitter.connect(rightMonoGain, 1); 

      stereoGain.gain.value = track.channelMode === 'stereo' ? 1 : 0;
      leftMonoGain.gain.value = track.channelMode === 'left' ? 1 : 0;
      rightMonoGain.gain.value = track.channelMode === 'right' ? 1 : 0;

      const eqLow = ctx.createBiquadFilter();
      eqLow.type = 'lowshelf';
      eqLow.frequency.value = 320;
      eqLow.gain.value = track.effects.eq.low;

      stereoGain.connect(eqLow);
      leftMonoGain.connect(eqLow);
      rightMonoGain.connect(eqLow);

      const eqMid = ctx.createBiquadFilter();
      eqMid.type = 'peaking';
      eqMid.frequency.value = 1000;
      eqMid.gain.value = track.effects.eq.mid;

      const eqHigh = ctx.createBiquadFilter();
      eqHigh.type = 'highshelf';
      eqHigh.frequency.value = 3200;
      eqHigh.gain.value = track.effects.eq.high;

      const dryGain = ctx.createGain();
      dryGain.gain.value = 1.0; 

      const reverbGain = ctx.createGain();
      reverbGain.gain.value = track.effects.reverb;
      const convolver = ctx.createConvolver();
      if (reverbImpulse) convolver.buffer = reverbImpulse;

      const delayGain = ctx.createGain();
      delayGain.gain.value = track.effects.delay;
      const delayNode = ctx.createDelay();
      delayNode.delayTime.value = 0.3; 
      const delayFeedback = ctx.createGain();
      delayFeedback.gain.value = 0.3; 

      const channelVolume = ctx.createGain();
      channelVolume.gain.value = track.muted ? 0 : track.volume;

      const panner = ctx.createStereoPanner();
      panner.pan.value = track.pan;

      // Connections
      eqLow.connect(eqMid);
      eqMid.connect(eqHigh);
      const eqOut = eqHigh;
      
      eqOut.connect(dryGain);
      
      eqOut.connect(convolver);
      convolver.connect(reverbGain);

      eqOut.connect(delayNode);
      delayNode.connect(delayFeedback);
      delayFeedback.connect(delayNode); 
      delayNode.connect(delayGain);

      dryGain.connect(channelVolume);
      reverbGain.connect(channelVolume);
      delayGain.connect(channelVolume);

      channelVolume.connect(panner);
      
      // Connect Panner to DESTINATION
      panner.connect(destination);

      // Connect Panner to ANALYSER (for visual feedback of what we hear)
      panner.connect(analyser);

      return {
          source,
          stereoGain, leftMonoGain, rightMonoGain,
          eqLow, eqMid, eqHigh,
          reverbGain, delayGain,
          gain: channelVolume,
          pan: panner,
          analyser // Export analyser
      };
  };

  const playAudio = async () => {
    initAudioContext();
    if (isPlaying || isBuffering) return;

    const ctx = audioContextRef.current;
    if (!ctx || !currentSongId) return;

    const song = getCurrentSong();
    if (!song) return;

    stopAudioNodes();
    setIsBuffering(true);
    const sessionId = Date.now();
    playbackSessionRef.current = sessionId;

    try {
        if (ctx.state === 'suspended') await ctx.resume();
        const now = ctx.currentTime + 0.1; 

        const preparedTracks = await Promise.all(song.tracks.map(async (track) => {
            if (playbackSessionRef.current !== sessionId) return null;
            try {
                const buffer = await prepareTrackBuffer(track, ctx);
                if (playbackSessionRef.current !== sessionId) return null;
                return { track, buffer };
            } catch (err) {
                console.warn(`Skipping track ${track.name} due to decode error.`);
                return null;
            }
        }));

        if (playbackSessionRef.current !== sessionId) {
            setIsBuffering(false);
            return;
        }

        let hasActiveTracks = false;
        preparedTracks.forEach((item) => {
            if (!item) return;
            const { track, buffer } = item;
            const nodes = buildTrackGraph(ctx, masterGainRef.current!, track, buffer, reverbBufferRef.current);
            nodes.source.start(now);
            
            nodes.source.onended = () => {};
            activeNodesRef.current.set(track.id, nodes);
            hasActiveTracks = true;
        });

        if (hasActiveTracks) {
            setIsPlaying(true);
        } else {
            setIsPlaying(false);
            alert("No tracks could be played.");
        }

    } catch (error) {
        console.error("Playback error:", error);
        alert("Playback failed. Please try again.");
    } finally {
        if (playbackSessionRef.current === sessionId) {
            setIsBuffering(false);
        }
    }
  };

  const stopAudioNodes = () => {
    activeNodesRef.current.forEach(node => {
      try { 
          node.source.stop(); 
          node.source.disconnect();
          // Disconnect visualizer to clean up
          node.analyser.disconnect();
      } catch(e) { }
    });
    activeNodesRef.current.clear();
  };

  const stopAudio = () => {
    playbackSessionRef.current = 0;
    stopAudioNodes();
    setIsPlaying(false);
    setIsBuffering(false);
  };

  const handlePlayToggle = () => {
      if (isPlaying || isBuffering) {
          stopAudio();
      } else {
          initAudioContext();
          playAudio();
      }
  };

  const updateTrack = (trackId: string, updates: Partial<Track>) => {
    const song = getCurrentSong();
    if (!song) return;

    const updatedTracks = song.tracks.map(t => t.id === trackId ? { 
        ...t, 
        ...updates,
        effects: updates.effects ? { ...t.effects, ...updates.effects } : t.effects 
    } : t);
    setSongs(songs.map(s => s.id === currentSongId ? { ...s, tracks: updatedTracks } : s));

    const nodes = activeNodesRef.current.get(trackId);
    if (nodes && audioContextRef.current) {
        const now = audioContextRef.current.currentTime;
        const ramp = 0.05;

        if (updates.volume !== undefined) nodes.gain.gain.setTargetAtTime(updates.volume, now, ramp);
        if (updates.pan !== undefined) nodes.pan.pan.setTargetAtTime(updates.pan, now, ramp);
        if (updates.muted !== undefined) {
             const track = updatedTracks.find(t => t.id === trackId);
             const targetVol = updates.muted ? 0 : (track?.volume || 0.8);
             nodes.gain.gain.setTargetAtTime(targetVol, now, ramp);
        }
        if (updates.effects) {
            if (updates.effects.eq) {
                if (updates.effects.eq.low !== undefined) nodes.eqLow.gain.setTargetAtTime(updates.effects.eq.low, now, ramp);
                if (updates.effects.eq.mid !== undefined) nodes.eqMid.gain.setTargetAtTime(updates.effects.eq.mid, now, ramp);
                if (updates.effects.eq.high !== undefined) nodes.eqHigh.gain.setTargetAtTime(updates.effects.eq.high, now, ramp);
            }
            if (updates.effects.reverb !== undefined) nodes.reverbGain.gain.setTargetAtTime(updates.effects.reverb, now, ramp);
            if (updates.effects.delay !== undefined) nodes.delayGain.gain.setTargetAtTime(updates.effects.delay, now, ramp);
        }
        
        if (updates.channelMode) {
             const mode = updates.channelMode;
             const switchRamp = 0.02;
             nodes.stereoGain.gain.setTargetAtTime(mode === 'stereo' ? 1 : 0, now, switchRamp);
             nodes.leftMonoGain.gain.setTargetAtTime(mode === 'left' ? 1 : 0, now, switchRamp);
             nodes.rightMonoGain.gain.setTargetAtTime(mode === 'right' ? 1 : 0, now, switchRamp);
        }
    }
  };

  const removeTrack = (trackId: string) => {
    const song = getCurrentSong();
    if (!song) return;
    const updatedTracks = song.tracks.filter(t => t.id !== trackId);
    setSongs(songs.map(s => s.id === currentSongId ? { ...s, tracks: updatedTracks } : s));
    
    // Clear Ref
    meterCanvasRefs.current.delete(trackId);

    const nodes = activeNodesRef.current.get(trackId);
    if (nodes) {
        try { nodes.source.stop(); } catch(e) {}
        activeNodesRef.current.delete(trackId);
    }
  };

  // Register Track Canvas Logic
  const handleRegisterMeter = (trackId: string, canvas: HTMLCanvasElement | null) => {
      if (canvas) {
          meterCanvasRefs.current.set(trackId, canvas);
      } else {
          meterCanvasRefs.current.delete(trackId);
      }
  };

  const updateCoverArt = (songId: string, url: string) => {
      setSongs(songs.map(s => s.id === songId ? { ...s, coverArtUrl: url } : s));
  };

  const startRecording = async () => {
    if (!currentSongId) return;
    initAudioContext();
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaRecorderRef.current = new MediaRecorder(stream);
        recordedChunksRef.current = [];
        mediaRecorderRef.current.ondataavailable = (e) => {
            if (e.data.size > 0) recordedChunksRef.current.push(e.data);
        };
        mediaRecorderRef.current.onstop = async () => {
            const blob = new Blob(recordedChunksRef.current, { type: 'audio/webm' });
            const file = new File([blob], `Recording ${new Date().toLocaleTimeString()}.webm`, { type: 'audio/webm' });
            
            const newTrack: Track = {
                id: uuid(),
                name: "Vocals/Rec",
                file: file,
                volume: 0.8,
                pan: 0,
                muted: false,
                solo: false,
                channelMode: 'stereo',
                effects: { eq: { low: 0, mid: 0, high: 0 }, reverb: 0, delay: 0 }
            };

            const song = songs.find(s => s.id === currentSongId);
            if (song) {
                const updatedSong = { ...song, tracks: [...song.tracks, newTrack] };
                setSongs(prev => prev.map(s => s.id === currentSongId ? updatedSong : s));
                storageService.saveSong(updatedSong);
            }
            stream.getTracks().forEach(track => track.stop());
        };
        mediaRecorderRef.current.start();
        setIsRecording(true);
        setRecordingTime(0);
        recordingIntervalRef.current = window.setInterval(() => {
            setRecordingTime(prev => prev + 1);
        }, 1000);
    } catch (err) {
        console.error("Recording error:", err);
        alert("Microphone access needed to record.");
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
        mediaRecorderRef.current.stop();
        setIsRecording(false);
        if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
    }
  };

  const exportMix = async () => {
      const song = getCurrentSong();
      if (!song || song.tracks.length === 0) return;
      setIsExporting(true);
      try {
          let maxDuration = 0;
          const tempCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
          const buffers = await Promise.all(song.tracks.map(t => prepareTrackBuffer(t, tempCtx)));
          buffers.forEach(b => { if (b.duration > maxDuration) maxDuration = b.duration; });
          if (maxDuration === 0) throw new Error("No audio data found.");

          const offlineCtx = new OfflineAudioContext(2, maxDuration * tempCtx.sampleRate, tempCtx.sampleRate);
          const impulse = createReverbImpulse(offlineCtx);

          buffers.forEach((buffer, index) => {
              const track = song.tracks[index];
              if (track.muted) return;
              buildTrackGraph(offlineCtx, offlineCtx.destination, track, buffer, impulse);
          });

          const renderedBuffer = await offlineCtx.startRendering();
          const wavBlob = bufferToWav(renderedBuffer);
          const url = URL.createObjectURL(wavBlob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `${song.title}-mix.wav`;
          a.click();
          URL.revokeObjectURL(url);
      } catch (err) {
          console.error("Export failed:", err);
          alert("Failed to export mix.");
      } finally {
          setIsExporting(false);
      }
  };

  const saveTitle = () => {
    setSongs(songs.map(s => s.id === currentSongId ? { ...s, title: tempTitle } : s));
    setEditingTitle(false);
  };

  if (!user) {
      return <LoginScreen onLogin={handleLogin} />;
  }

  const renderLibrary = () => {
    // Filter songs if playlist mode is active
    const displayedSongs = showPlaylistMode 
        ? songs.filter(song => song.isFavorite) 
        : songs;

    return (
    <div className="p-4 md:p-8 max-w-5xl mx-auto w-full overflow-y-auto h-full">
        <div className="flex flex-col md:flex-row justify-between items-center mb-6 md:mb-8 gap-4">
            <div>
                <h1 className="text-2xl md:text-4xl font-bold tracking-tight mb-1">
                    {showPlaylistMode ? 'Playlist of the Day' : 'Your Projects'}
                </h1>
                <p className="text-gray-400 text-sm flex items-center gap-2">
                    <UserIcon size={14} /> Logged in as <span className="text-white font-semibold">{user.name}</span>
                </p>
            </div>
            
            <div className="flex flex-wrap gap-2 justify-center">
                {/* Backup / Restore Controls */}
                <button 
                  onClick={handleBackup}
                  disabled={isBackingUp}
                  className="px-3 py-2 md:px-4 rounded-lg flex items-center gap-2 border border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700 transition-colors text-sm md:text-base"
                  title="Export all data"
                >
                  {isBackingUp ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />}
                  <span className="hidden lg:inline">Backup</span>
                </button>
                <label className="px-3 py-2 md:px-4 rounded-lg flex items-center gap-2 border border-gray-700 bg-gray-800 text-gray-300 hover:bg-gray-700 transition-colors cursor-pointer text-sm md:text-base" title="Import backup">
                  <UploadCloud size={20} />
                  <span className="hidden lg:inline">Restore</span>
                  <input type="file" accept=".json" onChange={handleRestore} className="hidden" />
                </label>
                
                <div className="w-px h-8 bg-gray-700 mx-2 hidden md:block"></div>

                 <button 
                    onClick={() => setShowPlaylistMode(!showPlaylistMode)}
                    className={`px-3 py-2 md:px-4 rounded-lg flex items-center gap-2 border transition-colors text-sm md:text-base ${
                        showPlaylistMode 
                        ? 'bg-yellow-600 border-yellow-500 text-white' 
                        : 'bg-gray-800 border-gray-700 text-gray-300 hover:bg-gray-700'
                    }`}
                >
                    <ListFilter size={20} /> <span className="hidden md:inline">Playlist Mode</span>
                </button>

                <button 
                    onClick={createSong}
                    className="bg-blue-600 hover:bg-blue-500 text-white px-3 py-2 md:px-4 rounded-lg flex items-center gap-2 shadow-lg transition-all text-sm md:text-base"
                >
                    <Plus size={20} /> <span className="hidden md:inline">New Project</span>
                </button>
                <button 
                    onClick={handleLogout}
                    className="bg-gray-800 hover:bg-red-900/50 hover:text-red-200 text-gray-400 px-3 py-2 rounded-lg flex items-center gap-2 border border-gray-700 transition-colors"
                    title="Logout"
                >
                    <LogOut size={20} />
                </button>
            </div>
        </div>

        {isLoadingData ? (
             <div className="flex flex-col items-center justify-center py-20">
                 <Loader2 size={48} className="animate-spin text-blue-500 mb-4" />
                 <p className="text-gray-400">Loading your studio...</p>
             </div>
        ) : (
            <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6 pb-8">
                    {displayedSongs.map(song => (
                        <div key={song.id} className="bg-gray-800 rounded-xl overflow-hidden border border-gray-700 hover:border-gray-500 transition-all group relative">
                            <div className="h-40 bg-gray-900 relative">
                                {song.coverArtUrl ? (
                                    <img src={song.coverArtUrl} alt={song.title} className="w-full h-full object-cover" />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center text-gray-600">
                                        <Music size={48} />
                                    </div>
                                )}
                                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                                    <button 
                                        onClick={() => handleOpenMixer(song.id)}
                                        className="bg-white text-black p-3 rounded-full hover:scale-110 transition-transform"
                                    >
                                        <Play size={24} fill="currentColor" />
                                    </button>
                                </div>
                                
                                {/* Favorite Toggle Button (Always visible or on hover) */}
                                <button
                                    onClick={(e) => toggleFavorite(e, song.id)}
                                    className="absolute top-2 right-2 p-2 rounded-full bg-black/40 hover:bg-black/60 transition-colors"
                                    title={song.isFavorite ? "Remove from playlist" : "Add to playlist"}
                                >
                                    <Star 
                                        size={18} 
                                        className={song.isFavorite ? "text-yellow-400" : "text-gray-400"} 
                                        fill={song.isFavorite ? "currentColor" : "none"}
                                    />
                                </button>
                            </div>
                            <div className="p-4">
                                <div className="flex justify-between items-start">
                                    <h3 className="font-bold text-lg truncate flex-1">{song.title}</h3>
                                </div>
                                <p className="text-gray-400 text-sm mb-4">{song.tracks.length} tracks</p>
                                <div className="flex gap-2">
                                    <button 
                                        onClick={() => handleOpenMixer(song.id)}
                                        className="flex-1 bg-gray-700 hover:bg-gray-600 py-2 rounded text-sm font-medium"
                                    >
                                        Open Mixer
                                    </button>
                                    <button 
                                        onClick={(e) => deleteProject(e, song.id)}
                                        className="bg-red-900/50 hover:bg-red-900 text-red-200 px-3 rounded flex items-center justify-center transition-colors"
                                        title="Delete Project"
                                    >
                                        <Trash2 size={16} />
                                    </button>
                                </div>
                            </div>
                        </div>
                    ))}
                </div>
                
                {displayedSongs.length === 0 && (
                    <div className="text-center py-20 text-gray-500 bg-gray-900/50 rounded-2xl border-2 border-dashed border-gray-800">
                        <ListMusic className="mx-auto w-16 h-16 mb-4 opacity-50" />
                        {showPlaylistMode ? (
                            <>
                                <p className="text-xl font-medium mb-2">Playlist is Empty</p>
                                <p className="text-sm">Star your favorite projects to add them to the daily playlist.</p>
                                <button 
                                    onClick={() => setShowPlaylistMode(false)}
                                    className="mt-4 text-blue-400 hover:underline"
                                >
                                    Show all projects
                                </button>
                            </>
                        ) : (
                            <>
                                <p className="text-xl font-medium mb-2">No projects yet</p>
                                <p className="text-sm">Click "New Project" to start creating your mix.</p>
                            </>
                        )}
                    </div>
                )}
            </>
        )}
    </div>
    );
  };

  const renderMixer = () => {
    const song = getCurrentSong();
    if (!song) return null;

    return (
        <div className="flex flex-col h-full overflow-hidden">
            <div className="bg-gray-900 border-b border-gray-800 p-2 md:p-4 flex flex-wrap md:flex-nowrap items-center justify-between shadow-md z-10 shrink-0 gap-y-2 gap-x-4">
                <div className="flex items-center gap-2 md:gap-4 shrink-0 w-full md:w-auto justify-between md:justify-start">
                    <div className="flex items-center gap-2 md:gap-4">
                        <button onClick={() => { stopAudio(); setCurrentView(AppView.LIBRARY); }} className="text-gray-400 hover:text-white flex items-center gap-1 text-sm md:text-base">
                            &larr; <span className="hidden md:inline">Library</span>
                        </button>
                        <div className="h-4 md:h-6 w-px bg-gray-700"></div>
                        
                        {editingTitle ? (
                            <div className="flex items-center gap-1 md:gap-2">
                                <input 
                                    autoFocus
                                    value={tempTitle}
                                    onChange={(e) => setTempTitle(e.target.value)}
                                    className="bg-gray-800 text-white px-2 py-1 rounded border border-blue-500 outline-none w-32 md:w-auto text-sm"
                                />
                                <button onClick={saveTitle} className="text-green-500"><Check size={16}/></button>
                                <button onClick={() => setEditingTitle(false)} className="text-red-500"><X size={16}/></button>
                            </div>
                        ) : (
                            <div className="flex items-center gap-2 group cursor-pointer max-w-[150px] md:max-w-xs" onClick={() => { setTempTitle(song.title); setEditingTitle(true); }}>
                                <h2 className="text-base md:text-xl font-bold truncate">{song.title}</h2>
                                <Edit size={14} className="text-gray-500 opacity-0 group-hover:opacity-100 hidden md:block" />
                            </div>
                        )}
                    </div>
                    <button 
                        onClick={() => setCurrentView(AppView.COVER_ART)}
                        className="text-xs flex items-center gap-1 bg-purple-900/50 hover:bg-purple-900 text-purple-200 px-2 py-1 rounded border border-purple-700/50"
                        title="Edit Cover Art"
                    >
                        <Edit size={12} /> <span className="hidden md:inline">Art</span>
                    </button>
                </div>

                <div className="flex items-center gap-2 md:gap-4 w-full md:w-auto justify-between md:justify-end">
                    <button 
                        onClick={isRecording ? stopRecording : startRecording}
                        className={`flex items-center gap-2 px-3 py-1.5 md:px-4 md:py-2 rounded-full font-bold transition-all text-xs md:text-sm ${
                            isRecording 
                            ? 'bg-red-600 text-white animate-pulse' 
                            : 'bg-gray-800 text-gray-300 hover:text-red-400 border border-gray-700'
                        }`}
                    >
                        {isRecording ? (
                            <>
                                <Square size={14} fill="currentColor"/> {recordingTime}s
                            </>
                        ) : (
                            <>
                                <Mic size={16} /> <span className="hidden md:inline">Rec</span>
                            </>
                        )}
                    </button>

                    <button 
                        onClick={handlePlayToggle}
                        disabled={isBuffering && !isPlaying}
                        className={`w-10 h-10 md:w-12 md:h-12 rounded-full flex items-center justify-center transition-all border-4 border-gray-800 shadow-lg ${
                            isPlaying 
                            ? 'bg-red-500 hover:bg-red-600 text-white shadow-[0_0_15px_rgba(239,68,68,0.4)]' 
                            : 'bg-green-500 hover:bg-green-600 text-white shadow-[0_0_15px_rgba(34,197,94,0.4)]'
                        } ${isBuffering ? 'opacity-70 cursor-wait' : ''}`}
                        title={isPlaying ? "Stop" : "Play"}
                    >
                        {isBuffering ? (
                            <Loader2 size={20} className="animate-spin" />
                        ) : (
                            isPlaying ? <Square size={16} fill="currentColor" /> : <Play size={20} fill="currentColor" className="ml-1" />
                        )}
                    </button>

                    <div className="flex items-center gap-2 border-l border-gray-700 pl-2 md:pl-4">
                        <button 
                            onClick={exportMix}
                            disabled={isExporting || song.tracks.length === 0}
                            className="bg-gray-700 hover:bg-gray-600 text-white p-2 md:px-3 md:py-2 rounded flex items-center gap-2 text-sm font-medium transition-colors disabled:opacity-50"
                            title="Export Mix"
                        >
                            {isExporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
                            <span className="hidden md:inline">Export</span>
                        </button>

                        <label className="cursor-pointer bg-blue-600 hover:bg-blue-500 text-white p-2 md:px-4 md:py-2 rounded flex items-center gap-2 text-sm font-medium transition-colors">
                            <Plus size={16} /> 
                            <span className="hidden md:inline">Import</span>
                            <input 
                                type="file" 
                                multiple 
                                accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.flac,.webm" 
                                className="hidden" 
                                onChange={handleFileUpload} 
                            />
                        </label>
                    </div>
                </div>
            </div>

            <div className="flex-1 bg-gray-900 overflow-x-auto overflow-y-hidden flex items-stretch p-2 md:p-4 gap-1 relative">
                {song.tracks.length === 0 ? (
                    <div className="flex-1 flex flex-col items-center justify-center text-gray-600 border-2 border-dashed border-gray-800 rounded-xl m-4">
                        <Music className="w-16 h-16 mb-4 opacity-20" />
                        <p className="text-lg mb-2 text-center">This project is empty.</p>
                        <p className="text-sm text-center">Import audio files or Record to start mixing.</p>
                    </div>
                ) : (
                   <>
                    {song.tracks.map(track => (
                        <TrackChannel 
                            key={track.id} 
                            track={track} 
                            updateTrack={updateTrack}
                            removeTrack={removeTrack}
                            onOpenFx={() => setActiveFxTrackId(track.id)}
                            onRegisterMeter={handleRegisterMeter}
                        />
                    ))}
                   </>
                )}
            </div>

            {activeFxTrackId && (
                <TrackFxModal 
                    track={song.tracks.find(t => t.id === activeFxTrackId)!}
                    updateTrack={updateTrack}
                    onClose={() => setActiveFxTrackId(null)}
                />
            )}
            
            <div className="bg-gray-950 text-gray-500 text-[10px] md:text-xs px-4 py-1 flex justify-between items-center border-t border-gray-800 shrink-0">
                <span>Total Tracks: {song.tracks.length}</span>
                <span className="flex items-center gap-2">
                    {autoSaveTimeoutRef.current && <span className="text-blue-500">Auto-saving...</span>}
                    Powered by Web Audio API & Gemini 2.5
                </span>
            </div>
        </div>
    );
  };

  return (
    <div className="h-[100dvh] w-screen bg-gray-900 text-white flex flex-col font-sans overflow-hidden">
        {currentView === AppView.LIBRARY && renderLibrary()}
        {currentView === AppView.MIXER && renderMixer()}
        {currentView === AppView.COVER_ART && getCurrentSong() && (
            <CoverArtEditor 
                song={getCurrentSong()!} 
                onBack={() => setCurrentView(AppView.MIXER)}
                onUpdateCover={updateCoverArt}
            />
        )}
    </div>
  );
};

export default App;
