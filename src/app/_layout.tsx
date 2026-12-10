import '../../global.css';
import { Slot } from 'expo-router';
import Head from 'expo-router/head';
import { useEffect } from 'react';
import { useFonts } from 'expo-font';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { DataProvider } from '../data/provider';
import { Shell } from '../ui/shell';

export default function Layout() {
  useFonts({
    Jakarta: PlusJakartaSans_400Regular,
    JakartaSemi: PlusJakartaSans_600SemiBold,
    JakartaBold: PlusJakartaSans_700Bold,
    JakartaHeavy: PlusJakartaSans_800ExtraBold,
  });
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
  }, []);
  return (
    <DataProvider>
      <Head><title>Luz Habana</title></Head>
      <Shell><Slot /></Shell>
    </DataProvider>
  );
}
