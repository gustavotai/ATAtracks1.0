
import { Song, Track } from '../types';

const DB_NAME = 'SonicBlendDB';
const DB_VERSION = 1;
const STORE_SONGS = 'songs';
const STORE_FILES = 'files';

interface SerializedTrack extends Omit<Track, 'file' | 'buffer'> {
  // We don't store the file object in the main JSON, nor the buffer
}

interface SerializedSong extends Omit<Song, 'tracks'> {
  tracks: SerializedTrack[];
}

// Helper: Blob to Base64
const blobToBase64 = (blob: Blob): Promise<string> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
};

// Helper: Base64 to Blob
const base64ToBlob = async (base64: string): Promise<Blob> => {
  const res = await fetch(base64);
  return await res.blob();
};

// Open Database
const openDB = (): Promise<IDBDatabase> => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_SONGS)) {
        const songStore = db.createObjectStore(STORE_SONGS, { keyPath: 'id' });
        songStore.createIndex('userId', 'userId', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_FILES)) {
        db.createObjectStore(STORE_FILES); // Key is trackId, Value is Blob/File
      }
    };

    request.onsuccess = (event) => resolve((event.target as IDBOpenDBRequest).result);
    request.onerror = (event) => reject((event.target as IDBOpenDBRequest).error);
  });
};

export const storageService = {
  
  async saveSong(song: Song): Promise<void> {
    const db = await openDB();
    const transaction = db.transaction([STORE_SONGS, STORE_FILES], 'readwrite');
    const songStore = transaction.objectStore(STORE_SONGS);
    const fileStore = transaction.objectStore(STORE_FILES);

    // 1. Separate Files from Metadata
    const serializedTracks: SerializedTrack[] = [];
    
    for (const track of song.tracks) {
      // Save file blob separately if it exists
      if (track.file) {
        fileStore.put(track.file, track.id);
      }
      
      // Create lightweight track object
      const { file, buffer, ...trackMetadata } = track;
      serializedTracks.push(trackMetadata);
    }

    // 2. Save Song Metadata
    const serializedSong: SerializedSong = {
      ...song,
      tracks: serializedTracks,
      updatedAt: Date.now()
    };

    songStore.put(serializedSong);

    return new Promise((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  },

  async getSongsByUser(userId: string): Promise<Song[]> {
    const db = await openDB();
    const transaction = db.transaction([STORE_SONGS, STORE_FILES], 'readonly');
    const songStore = transaction.objectStore(STORE_SONGS);
    const fileStore = transaction.objectStore(STORE_FILES);
    const index = songStore.index('userId');

    return new Promise((resolve, reject) => {
      const request = index.getAll(userId);

      request.onsuccess = async () => {
        const serializedSongs: SerializedSong[] = request.result;
        
        // Reconstruct Songs (fetch files)
        try {
          const songs: Song[] = await Promise.all(serializedSongs.map(async (s) => {
             const tracks: Track[] = await Promise.all(s.tracks.map(async (t) => {
                 return new Promise<Track>((resolveTrack, rejectTrack) => {
                     const fileReq = fileStore.get(t.id);
                     fileReq.onsuccess = () => {
                         const file = fileReq.result as File;
                         resolveTrack({
                             ...t,
                             file: file || new File([], "missing.wav", { type: 'audio/wav' }),
                         });
                     };
                     fileReq.onerror = () => rejectTrack(fileReq.error);
                 });
             }));
             return { ...s, tracks };
          }));
          resolve(songs);
        } catch (err) {
          reject(err);
        }
      };
      
      request.onerror = () => reject(request.error);
    });
  },

  async deleteSong(songId: string): Promise<void> {
      const db = await openDB();
      const transaction = db.transaction([STORE_SONGS, STORE_FILES], 'readwrite');
      const songStore = transaction.objectStore(STORE_SONGS);
      
      const getReq = songStore.get(songId);
      
      getReq.onsuccess = () => {
          const song = getReq.result as SerializedSong;
          if (song) {
              const fileStore = transaction.objectStore(STORE_FILES);
              song.tracks.forEach(t => {
                  fileStore.delete(t.id);
              });
              songStore.delete(songId);
          }
      };

      return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
  },

  /**
   * Exports all data for a user as a JSON string (Backup).
   * WARNING: Large files will consume memory.
   */
  async exportUserData(userId: string): Promise<string> {
    const songs = await this.getSongsByUser(userId);
    
    const exportData = {
      version: 1,
      timestamp: Date.now(),
      userId,
      songs: await Promise.all(songs.map(async (song) => {
        // Convert tracks to a format that includes the file data as Base64
        const tracksWithData = await Promise.all(song.tracks.map(async (track) => {
             const base64 = await blobToBase64(track.file);
             return {
               ...track,
               fileData: base64,
               fileType: track.file.type,
               fileName: track.file.name,
               // Remove circular/buffer refs
               file: undefined, 
               buffer: undefined 
             };
        }));
        return {
          ...song,
          tracks: tracksWithData
        };
      }))
    };
    
    return JSON.stringify(exportData);
  },

  /**
   * Imports data from a JSON string (Restore).
   */
  async importUserData(jsonString: string): Promise<void> {
      const data = JSON.parse(jsonString);
      if (!data.songs || !Array.isArray(data.songs)) {
        throw new Error("Invalid backup file format");
      }

      const db = await openDB();
      const transaction = db.transaction([STORE_SONGS, STORE_FILES], 'readwrite');
      const songStore = transaction.objectStore(STORE_SONGS);
      const fileStore = transaction.objectStore(STORE_FILES);

      for (const songData of data.songs) {
          const tracks = [];
          for (const trackData of songData.tracks) {
              // Convert Base64 back to Blob/File
              const blob = await base64ToBlob(trackData.fileData);
              const file = new File([blob], trackData.fileName, { type: trackData.fileType });
              
              // Store file
              fileStore.put(file, trackData.id);

              // Prepare track metadata
              const { fileData, fileType, fileName, ...cleanTrack } = trackData;
              tracks.push(cleanTrack);
          }

          // Store Song Metadata
          const songMetadata = {
              ...songData,
              tracks: tracks,
              updatedAt: Date.now()
          };
          songStore.put(songMetadata);
      }
      
      return new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
      });
  }
};
