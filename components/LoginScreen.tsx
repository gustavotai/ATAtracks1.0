import React, { useState } from 'react';
import { Music, ArrowRight, UserCircle } from 'lucide-react';

interface LoginScreenProps {
  onLogin: (username: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin }) => {
  const [username, setUsername] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (username.trim()) {
        onLogin(username.trim());
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gray-950 flex flex-col items-center justify-center p-4 relative overflow-hidden">
      {/* Background Decor */}
      <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-600/10 rounded-full blur-[100px]"></div>
      <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-600/10 rounded-full blur-[100px]"></div>

      <div className="max-w-md w-full bg-gray-900 border border-gray-800 rounded-2xl shadow-2xl p-8 relative z-10 flex flex-col items-center text-center">
        
        <div className="w-20 h-20 bg-gradient-to-br from-blue-600 to-purple-600 rounded-2xl flex items-center justify-center mb-6 shadow-lg shadow-purple-900/20 transform rotate-3">
            <Music size={40} className="text-white" />
        </div>

        <h1 className="text-3xl font-bold text-white mb-2">ATAtracks 1.0</h1>
        <p className="text-gray-400 mb-8">
            Professional multitrack mixer. Login to access your personal projects.
        </p>

        <form onSubmit={handleSubmit} className="w-full space-y-4">
            <div className="text-left">
                <label className="block text-xs font-medium text-gray-400 uppercase mb-1 ml-1">Username</label>
                <div className="relative">
                    <UserCircle className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-500" size={20} />
                    <input 
                        type="text"
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        placeholder="Enter your name"
                        className="w-full bg-gray-800 border border-gray-700 text-white pl-10 pr-4 py-3 rounded-xl focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all"
                        required
                    />
                </div>
            </div>

            <button 
                type="submit"
                className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-bold py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-all transform active:scale-95 shadow-lg"
            >
                <span>Enter Studio</span>
                <ArrowRight size={18} />
            </button>
        </form>

        <div className="mt-8 pt-6 border-t border-gray-800 w-full">
            <p className="text-xs text-gray-500">
                Projects are saved locally in this browser for your username.
            </p>
        </div>
      </div>
    </div>
  );
};