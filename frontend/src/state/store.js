import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export const useGameStore = create(
  persist(
    (set) => ({
      currentUser: '',
      soundEnabled: true,
      showThreats: false,
      reviewCache: {},
      health: null,
      setCurrentUser: (user) => set({ currentUser: (user || '').trim() }),
      toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),
      toggleThreats: () => set((s) => ({ showThreats: !s.showThreats })),
      setReviewCache: (gameId, data) =>
        set((s) => ({
          reviewCache: { ...s.reviewCache, [gameId]: data },
        })),
      setHealth: (health) => set({ health }),
    }),
    {
      name: 'chessqueen-storage-v3',
      partialize: (state) => ({
        currentUser: state.currentUser,
        soundEnabled: state.soundEnabled,
        showThreats: state.showThreats,
      }),
    }
  )
);
