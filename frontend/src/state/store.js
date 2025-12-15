import { create } from 'zustand';

export const useGameStore = create((set) => ({
    currentUser: 'Ablevens76', // Default
    setCurrentUser: (user) => set({ currentUser: user }),
}));
