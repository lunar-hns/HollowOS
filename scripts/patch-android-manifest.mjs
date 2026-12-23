#!/usr/bin/env node
/**
 * Injeta de forma idempotente as permissões Android (incluindo Android 13/14+) no
 * android/app/src/main/AndroidManifest.xml gerado pelo Capacitor no CI.
 *
 * Permissões declaradas:
 * - POST_NOTIFICATIONS (Android 13+ / API 33+): avisos de rotina e fim de cronômetro
 * - ACCESS_COARSE_LOCATION / ACCESS_FINE_LOCATION: detecção de cidade, clima e lugares próximos
 * - READ_MEDIA_IMAGES / READ_MEDIA_VISUAL_USER_SELECTED / READ_EXTERNAL_STORAGE (<=32): galeria/avatar/wallpaper
 * - CAMERA: digitalização de fotos nos Cadernos e captura de imagem
 * - WAKE_LOCK / VIBRATE / SCHEDULE_EXACT_ALARM: timers confiáveis e feedback tátil
 */
import fs from 'node:fs';
import path from 'node:path';

const manifestPath = path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml');

if (!fs.existsSync(manifestPath)) {
  console.log('[patch-android-manifest] Manifesto não encontrado em:', manifestPath);
  process.exit(0);
}

let xml = fs.readFileSync(manifestPath, 'utf8');

const REQUIRED_PERMISSIONS = [
  {
    name: 'android.permission.POST_NOTIFICATIONS',
    tag: '    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />'
  },
  {
    name: 'android.permission.ACCESS_COARSE_LOCATION',
    tag: '    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />'
  },
  {
    name: 'android.permission.ACCESS_FINE_LOCATION',
    tag: '    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />'
  },
  {
    name: 'android.permission.READ_MEDIA_IMAGES',
    tag: '    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />'
  },
  {
    name: 'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    tag: '    <uses-permission android:name="android.permission.READ_MEDIA_VISUAL_USER_SELECTED" />'
  },
  {
    name: 'android.permission.READ_EXTERNAL_STORAGE',
    tag: '    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />'
  },
  {
    name: 'android.permission.CAMERA',
    tag: '    <uses-permission android:name="android.permission.CAMERA" />'
  },
  {
    name: 'android.permission.WAKE_LOCK',
    tag: '    <uses-permission android:name="android.permission.WAKE_LOCK" />'
  },
  {
    name: 'android.permission.VIBRATE',
    tag: '    <uses-permission android:name="android.permission.VIBRATE" />'
  },
  {
    name: 'android.permission.SCHEDULE_EXACT_ALARM',
    tag: '    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />'
  }
];

const missingTags = REQUIRED_PERMISSIONS
  .filter(p => !xml.includes(p.name))
  .map(p => p.tag);

if (missingTags.length === 0) {
  console.log('[patch-android-manifest] Todas as permissões já estão declaradas.');
  process.exit(0);
}

const insertion = `\n    <!-- Permissões HollowOS (Android 13/14+ e compatibilidade) -->\n${missingTags.join('\n')}\n`;

if (xml.includes('<application')) {
  xml = xml.replace('<application', `${insertion}\n    <application`);
} else if (xml.includes('</manifest>')) {
  xml = xml.replace('</manifest>', `${insertion}</manifest>`);
}

fs.writeFileSync(manifestPath, xml, 'utf8');
console.log(`[patch-android-manifest] Injetadas ${missingTags.length} permissões em ${manifestPath}`);
