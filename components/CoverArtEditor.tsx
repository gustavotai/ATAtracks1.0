
import React, { useState, useRef } from 'react';
import { Song } from '../types';
import { editImageWithGemini } from '../services/geminiService';
import { Wand2, Upload, Save, Loader2, Image as ImageIcon } from 'lucide-react';

interface CoverArtEditorProps {
  song: Song;
  onUpdateCover: (songId: string, newCoverUrl: string) => void;
  onBack: () => void;
}

export const CoverArtEditor: React.FC<CoverArtEditorProps> = ({ song, onUpdateCover, onBack }) => {
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string>(song.coverArtUrl || '');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setPreviewUrl(ev.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGenerate = async () => {
    if (!previewUrl) {
      setError("Please upload a base image first.");
      return;
    }
    if (!prompt.trim()) {
      setError("Please enter a text prompt.");
      return;
    }

    setIsGenerating(true);
    setError(null);

    try {
      // Extract base64 and mime type from data URL
      // Format: data:image/png;base64,iVBORw0KGgo...
      const matches = previewUrl.match(/^data:(.+);base64,(.+)$/);
      if (!matches || matches.length !== 3) {
        throw new Error("Invalid image format. Please upload a valid image file.");
      }

      const mimeType = matches[1];
      const base64Data = matches[2];

      const newImageUrl = await editImageWithGemini(base64Data, mimeType, prompt);
      setPreviewUrl(newImageUrl);
    } catch (err: any) {
      setError(err.message || "Failed to generate image.");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSave = () => {
    onUpdateCover(song.id, previewUrl);
    onBack();
  };

  return (
    <div className="flex flex-col h-full bg-gray-900 text-white p-4 md:p-6 max-w-4xl mx-auto w-full overflow-y-auto">
      <div className="flex justify-between items-center mb-6 md:mb-8 shrink-0">
        <div>
          <h2 className="text-xl md:text-2xl font-bold flex items-center gap-2">
            <Wand2 className="text-purple-400" />
            AI Cover Art
          </h2>
          <p className="text-gray-400 text-xs md:text-sm mt-1">
            Use "Nano banana" to edit your cover art.
          </p>
        </div>
        <button onClick={onBack} className="text-gray-400 hover:text-white px-3 py-1 rounded border border-gray-700">
          Close
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 flex-1 pb-4">
        {/* Left Column: Image Preview */}
        <div className="flex flex-col gap-4">
            <div className="aspect-square w-full bg-gray-800 rounded-lg border-2 border-dashed border-gray-700 flex items-center justify-center relative overflow-hidden group">
                {previewUrl ? (
                    <img src={previewUrl} alt="Cover Preview" className="w-full h-full object-cover" />
                ) : (
                    <div className="text-center p-6">
                        <ImageIcon className="w-12 h-12 text-gray-600 mx-auto mb-2" />
                        <p className="text-gray-500">No image selected</p>
                    </div>
                )}
                
                {/* Overlay Upload Button */}
                <div className={`absolute inset-0 bg-black/60 transition-opacity flex items-center justify-center ${previewUrl ? 'opacity-0 group-hover:opacity-100' : 'opacity-100'}`}>
                    <button 
                        onClick={() => fileInputRef.current?.click()}
                        className="bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-full flex items-center gap-2"
                    >
                        <Upload size={16} /> {previewUrl ? 'Change Image' : 'Upload Base Image'}
                    </button>
                </div>
                <input 
                    type="file" 
                    ref={fileInputRef} 
                    className="hidden" 
                    accept="image/*" 
                    onChange={handleFileUpload}
                />
            </div>
            
            {previewUrl && (
                <div className="flex justify-end">
                    <button 
                        onClick={handleSave}
                        className="w-full md:w-auto bg-green-600 hover:bg-green-500 text-white px-6 py-3 md:py-2 rounded-lg flex items-center justify-center gap-2 font-medium"
                    >
                        <Save size={18} /> Save as Cover
                    </button>
                </div>
            )}
        </div>

        {/* Right Column: Controls */}
        <div className="flex flex-col gap-6">
            <div className="bg-gray-800 p-4 md:p-6 rounded-lg border border-gray-700">
                <label className="block text-sm font-medium text-gray-300 mb-2">
                    Magic Prompt
                </label>
                <textarea
                    value={prompt}
                    onChange={(e) => setPrompt(e.target.value)}
                    placeholder="e.g., 'Add a neon cyber city background', 'Make it look like a vintage vinyl cover', 'Add a cat playing guitar'"
                    className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-purple-500 focus:border-transparent min-h-[120px] text-sm md:text-base"
                />
                
                <div className="mt-4">
                    <button
                        onClick={handleGenerate}
                        disabled={isGenerating || !previewUrl}
                        className={`w-full py-3 rounded-lg font-bold flex items-center justify-center gap-2 transition-all ${
                            isGenerating || !previewUrl
                            ? 'bg-gray-700 text-gray-500 cursor-not-allowed'
                            : 'bg-gradient-to-r from-purple-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white shadow-lg shadow-purple-900/20'
                        }`}
                    >
                        {isGenerating ? (
                            <>
                                <Loader2 className="animate-spin" /> processing...
                            </>
                        ) : (
                            <>
                                <Wand2 size={18} /> Generate with Gemini
                            </>
                        )}
                    </button>
                </div>
                {error && (
                    <div className="mt-4 p-3 bg-red-900/30 border border-red-800 text-red-200 text-sm rounded">
                        {error}
                    </div>
                )}
            </div>

            <div className="bg-gray-800/50 p-4 rounded-lg hidden md:block">
                <h3 className="text-sm font-bold text-gray-400 uppercase mb-2">Tips</h3>
                <ul className="text-sm text-gray-500 space-y-2 list-disc pl-4">
                    <li>Start with a simple base image for best results.</li>
                    <li>Be specific about the style (e.g., "oil painting", "pixel art").</li>
                    <li>Describe what you want to <strong>add</strong> or <strong>change</strong>.</li>
                    <li>The model is <strong>Gemini 2.5 Flash Image</strong>, optimized for speed and editing.</li>
                </ul>
            </div>
        </div>
      </div>
    </div>
  );
};
