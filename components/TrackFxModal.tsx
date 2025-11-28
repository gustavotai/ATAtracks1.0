
import React from 'react';
import { Track, TrackEffects } from '../types';
import { X, Sliders } from 'lucide-react';

interface TrackFxModalProps {
  track: Track;
  updateTrack: (id: string, updates: Partial<Track>) => void;
  onClose: () => void;
}

export const TrackFxModal: React.FC<TrackFxModalProps> = ({ track, updateTrack, onClose }) => {
  
  const handleEqChange = (band: keyof TrackEffects['eq'], value: number) => {
    updateTrack(track.id, {
      effects: {
        ...track.effects,
        eq: {
          ...track.effects.eq,
          [band]: value
        }
      }
    });
  };

  const handleEffectChange = (effect: 'reverb' | 'delay', value: number) => {
    updateTrack(track.id, {
      effects: {
        ...track.effects,
        [effect]: value
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
      <div className="bg-gray-800 border border-gray-600 rounded-xl shadow-2xl w-full max-w-sm overflow-hidden flex flex-col max-h-[90vh]">
        <div className="bg-gray-900 p-3 flex justify-between items-center border-b border-gray-700 shrink-0">
          <h3 className="font-bold flex items-center gap-2">
             <Sliders size={16} className="text-purple-400"/> {track.name} FX
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-white p-1">
            <X size={20} />
          </button>
        </div>
        
        <div className="p-4 space-y-6 overflow-y-auto custom-scrollbar">
            
            {/* EQ Section */}
            <div className="space-y-3">
                <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">3-Band EQ (dB)</div>
                
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs w-8 text-gray-300">High</span>
                        <input 
                            type="range" min="-20" max="20" step="1"
                            value={track.effects.eq.high}
                            onChange={(e) => handleEqChange('high', parseFloat(e.target.value))}
                            className="flex-1 mx-2 h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer"
                        />
                        <span className="text-xs w-6 text-right text-gray-500">{track.effects.eq.high}</span>
                    </div>
                    <div className="flex items-center justify-between">
                        <span className="text-xs w-8 text-gray-300">Mid</span>
                        <input 
                            type="range" min="-20" max="20" step="1"
                            value={track.effects.eq.mid}
                            onChange={(e) => handleEqChange('mid', parseFloat(e.target.value))}
                            className="flex-1 mx-2 h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer"
                        />
                        <span className="text-xs w-6 text-right text-gray-500">{track.effects.eq.mid}</span>
                    </div>
                    <div className="flex items-center justify-between">
                        <span className="text-xs w-8 text-gray-300">Low</span>
                        <input 
                            type="range" min="-20" max="20" step="1"
                            value={track.effects.eq.low}
                            onChange={(e) => handleEqChange('low', parseFloat(e.target.value))}
                            className="flex-1 mx-2 h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer"
                        />
                        <span className="text-xs w-6 text-right text-gray-500">{track.effects.eq.low}</span>
                    </div>
                </div>
            </div>

            <div className="h-px bg-gray-700"></div>

            {/* Reverb & Delay */}
            <div className="space-y-4">
                 <div>
                    <div className="flex justify-between items-center mb-1">
                        <span className="text-xs font-bold text-gray-400 uppercase">Reverb Mix</span>
                        <span className="text-xs text-purple-400">{Math.round(track.effects.reverb * 100)}%</span>
                    </div>
                    <input 
                        type="range" min="0" max="1" step="0.05"
                        value={track.effects.reverb}
                        onChange={(e) => handleEffectChange('reverb', parseFloat(e.target.value))}
                        className="w-full h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer"
                    />
                 </div>
                 
                 <div>
                    <div className="flex justify-between items-center mb-1">
                        <span className="text-xs font-bold text-gray-400 uppercase">Delay Mix</span>
                        <span className="text-xs text-blue-400">{Math.round(track.effects.delay * 100)}%</span>
                    </div>
                    <input 
                        type="range" min="0" max="1" step="0.05"
                        value={track.effects.delay}
                        onChange={(e) => handleEffectChange('delay', parseFloat(e.target.value))}
                        className="w-full h-1 bg-gray-600 rounded-lg appearance-none cursor-pointer"
                    />
                 </div>
            </div>

        </div>
        <div className="bg-gray-900 p-3 text-center shrink-0">
             <button onClick={onClose} className="text-xs text-gray-500 hover:text-white py-2 px-4 rounded hover:bg-gray-800">Close Panel</button>
        </div>
      </div>
    </div>
  );
};
