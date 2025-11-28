
export interface TrackEffects {
  eq: {
    low: number; // dB -20 to 20
    mid: number; // dB -20 to 20
    high: number; // dB -20 to 20
  };
  reverb: number; // 0 to 1 (Send Level)
  delay: number; // 0 to 1 (Send Level)
}

export type ChannelMode = 'stereo' | 'left' | 'right';

export interface Track {
  id: string;
  name: string;
  file: File;
  buffer?: AudioBuffer;
  volume: number; // 0 to 1
  pan: number; // -1 to 1
  muted: boolean;
  solo: boolean;
  channelMode: ChannelMode;
  effects: TrackEffects;
}

export interface Song {
  id: string;
  userId: string;
  title: string;
  coverArtUrl?: string; // Data URL
  tracks: Track[];
  isFavorite?: boolean; // New field for Playlist/Favorites
  createdAt?: number;
  updatedAt?: number;
}

export interface User {
  id: string;
  name: string;
}

export enum AppView {
  LIBRARY = 'LIBRARY',
  MIXER = 'MIXER',
  COVER_ART = 'COVER_ART'
}

export interface GeminiError {
  message: string;
}