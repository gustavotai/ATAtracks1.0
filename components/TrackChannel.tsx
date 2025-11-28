import React, { useEffect, useRef } from 'react';
import { Track, ChannelMode } from '../types';
import { Mic2, MoveHorizontal, Sliders } from 'lucide-react';

interface TrackChannelProps {
  track: Track;
  updateTrack: (id: string, updates: Partial<Track>) => void;
  removeTrack: (id: string) => void;
  onOpenFx: (trackId: string) => void;
  onRegisterMeter: (trackId: string, canvas: HTMLCanvasElement | null) => void;
}

export const TrackChannel: React.FC<TrackChannelProps> = ({ track, updateTrack, removeTrack, onOpenFx, onRegisterMeter }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (canvasRef.current) {
        onRegisterMeter(track.id, canvasRef.current);
    }
    return () => {
        onRegisterMeter(track.id, null);
    };
  }, [track.id, onRegisterMeter]);
  
  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateTrack(track.id, { volume: parseFloat(e.target.value) });
  };

  const handlePanChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateTrack(track.id, { pan: parseFloat(e.target.value) });
  };

  const toggleMute = () => {
    updateTrack(track.id, { muted: !track.muted });
  };

  const handleNameChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    updateTrack(track.id, { name: e.target.value });
  };

  const handleChannelMode = (mode: ChannelMode) => {
      updateTrack(track.id, { channelMode: mode });
  };

  return (
    <div className="flex flex-col w-32 bg-gray-800 border-r border-gray-700 h-full relative group shadow-lg shrink-0">
       {/* Header / Name */}
      <div className="p-1.5 bg-gray-900 border-b border-gray-700 shrink-0">
        <div className="flex items-center justify-center mb-1 gap-2">
            <Mic2 className="w-3 h-3 text-blue-400" />
            <button 
                onClick={() => onOpenFx(track.id)}
                className="text-[10px] bg-gray-800 hover:bg-gray-700 border border-gray-600 rounded px-1 flex items-center gap-1 transition-colors"
                title="Effects"
            >
                <Sliders size={8} /> FX
            </button>
        </div>
        <input 
          type="text" 
          value={track.name}
          onChange={handleNameChange}
          className="w-full bg-transparent text-center text-xs text-gray-300 focus:text-white focus:outline-none border-b border-transparent focus:border-blue-500 transition-colors"
        />
      </div>

      {/* Controls Container - Scrollable for landscape mobile */}
      <div className="flex-1 flex flex-col items-center py-2 space-y-2 overflow-y-auto overflow-x-hidden custom-scrollbar">
        
        {/* Channel Mode Selector */}
        <div className="flex gap-1 shrink-0">
            {(['stereo', 'left', 'right'] as ChannelMode[]).map((mode) => (
                <button
                    key={mode}
                    onClick={() => handleChannelMode(mode)}
                    className={`text-[9px] px-1.5 py-0.5 rounded uppercase font-bold border ${
                        track.channelMode === mode 
                        ? 'bg-blue-600 border-blue-500 text-white' 
                        : 'bg-gray-700 border-gray-600 text-gray-400 hover:border-gray-500'
                    }`}
                    title={`Input Mode: ${mode}`}
                >
                    {mode === 'stereo' ? 'ST' : mode === 'left' ? 'L' : 'R'}
                </button>
            ))}
        </div>

        {/* Pan Control */}
        <div className="flex flex-col items-center w-full px-2 shrink-0">
            <div className="flex items-center justify-between w-full text-[10px] text-gray-500 mb-1">
                <span>L</span>
                <MoveHorizontal className="w-3 h-3" />
                <span>R</span>
            </div>
            <input
                type="range"
                min="-1"
                max="1"
                step="0.1"
                value={track.pan}
                onChange={handlePanChange}
                className="w-full h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer"
            />
             <span className="text-[10px] text-gray-400 mt-1">{track.pan.toFixed(1)}</span>
        </div>

        {/* Volume Fader Area + VU Meter */}
        <div className="flex-1 w-full flex flex-row items-center justify-center gap-3 relative px-1 min-h-[160px]">
             
             {/* VU Meter Canvas - Fixed Width Container */}
             <div className="h-full max-h-48 w-4 bg-gray-950 rounded-sm overflow-hidden border border-gray-800 relative shadow-inner shrink-0">
                <canvas 
                    ref={canvasRef}
                    width={16}
                    height={192} 
                    className="w-full h-full block"
                />
             </div>

             {/* Volume Track & Slider - Fixed Width Container to prevent expansion */}
             <div className="h-full max-h-48 w-10 relative flex items-center justify-center shrink-0">
                 {/* Background Line */}
                 <div className="absolute h-full w-1.5 bg-gray-700 rounded-full pointer-events-none"></div>
                 
                 {/* Absolute Positioned Slider to avoid layout blowout */}
                 <input
                    type="range"
                    min="0"
                    max="1.2"
                    step="0.01"
                    value={track.volume}
                    onChange={handleVolumeChange}
                    className="absolute w-40 h-10 appearance-none bg-transparent cursor-pointer vertical-slider"
                    style={{ margin: 0, zIndex: 10 }}
                />
             </div>
        </div>
        
        {/* Value Display */}
        <div className="text-xs font-mono text-green-400 bg-gray-900 px-2 py-1 rounded shrink-0">
            {Math.round(track.volume * 100)}%
        </div>

      </div>

      {/* Mute/Solo/Delete Footer */}
      <div className="p-1.5 bg-gray-900 border-t border-gray-700 space-y-1.5 shrink-0">
        <button
            onClick={toggleMute}
            className={`w-full py-1.5 text-xs font-bold rounded uppercase tracking-wider transition-all ${
                track.muted 
                ? 'bg-red-500 text-white shadow-[0_0_10px_rgba(239,68,68,0.5)]' 
                : 'bg-gray-700 text-gray-400 hover:bg-gray-600'
            }`}
        >
            {track.muted ? 'Muted' : 'Mute'}
        </button>
        <button
            onClick={() => removeTrack(track.id)}
            className="w-full py-1 text-[10px] text-gray-500 hover:text-red-400 transition-colors"
        >
            Remove
        </button>
      </div>
    </div>
  );
};