// Idempotent Android project configurator invoked after `npx cap add android`.
// Patches AndroidManifest.xml, MainActivity.(java|kt), and android/app/build.gradle.

import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const pkgPath = path.join(root, 'package.json');
const manifestPath = path.join(root, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const gradlePath = path.join(root, 'android', 'app', 'build.gradle');
const variablesPath = path.join(root, 'android', 'variables.gradle');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function findMainActivity(dir) {
  if (!fs.existsSync(dir)) return null;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      const found = findMainActivity(full);
      if (found) return found;
    } else if (entry.name === 'MainActivity.java' || entry.name === 'MainActivity.kt') {
      return full;
    }
  }
  return null;
}

function patchManifest() {
  if (!fs.existsSync(manifestPath)) {
    console.warn(`[configure-android] Skipping missing ${manifestPath}`);
    return;
  }
  let xml = fs.readFileSync(manifestPath, 'utf8');

  // Ensure INTERNET permission for optional Co-op rooms
  if (!xml.includes('android.permission.INTERNET')) {
    xml = xml.replace(
      '<application',
      '    <uses-permission android:name="android.permission.INTERNET" />\n\n    <application',
    );
  }

  // Ensure hardware acceleration on <application>
  if (!xml.includes('android:hardwareAccelerated=')) {
    xml = xml.replace(
      '<application',
      '<application\n        android:hardwareAccelerated="true"',
    );
  }

  // Ensure landscape orientation and stable configChanges on <activity>
  const desiredConfig =
    'orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode';
  if (/android:configChanges="[^"]*"/.test(xml)) {
    xml = xml.replace(/android:configChanges="[^"]*"/, `android:configChanges="${desiredConfig}"`);
  }
  if (/android:screenOrientation="[^"]*"/.test(xml)) {
    xml = xml.replace(
      /android:screenOrientation="[^"]*"/,
      'android:screenOrientation="sensorLandscape"',
    );
  } else {
    xml = xml.replace(
      /<activity\b/,
      '<activity\n            android:screenOrientation="sensorLandscape"',
    );
  }

  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('[configure-android] Patched AndroidManifest.xml');
}

function patchMainActivity() {
  const javaDir = path.join(root, 'android', 'app', 'src', 'main', 'java');
  const file = findMainActivity(javaDir);
  if (!file) {
    console.warn('[configure-android] MainActivity not found — skipping');
    return;
  }
  let src = fs.readFileSync(file, 'utf8');
  if (src.includes('FLAG_KEEP_SCREEN_ON')) {
    console.log(`[configure-android] ${path.basename(file)} already configured`);
    return;
  }

  if (file.endsWith('.java')) {
    const pkgMatch = src.match(/^package\s+([^;]+);/m);
    const pkg = pkgMatch ? pkgMatch[1] : 'com.jellycity.game';
    const javaContent = `package ${pkg};

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        applyImmersiveFullscreen();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) {
            applyImmersiveFullscreen();
        }
    }

    private void applyImmersiveFullscreen() {
        View decorView = getWindow().getDecorView();
        decorView.setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                | View.SYSTEM_UI_FLAG_FULLSCREEN
        );
    }
}
`;
    fs.writeFileSync(file, javaContent, 'utf8');
  } else {
    src = src.replace(
      'super.onCreate(savedInstanceState)',
      'super.onCreate(savedInstanceState)\n        window.addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)',
    );
    fs.writeFileSync(file, src, 'utf8');
  }
  console.log(`[configure-android] Patched ${path.basename(file)} (immersive + keep screen on)`);
}

function patchGradle() {
  const pkg = readJson(pkgPath);
  const versionName = String(pkg.version || '0.1.0');

  if (fs.existsSync(gradlePath)) {
    let gradle = fs.readFileSync(gradlePath, 'utf8');
    if (/versionName\s+"[^"]*"/.test(gradle)) {
      gradle = gradle.replace(/versionName\s+"[^"]*"/, `versionName "${versionName}"`);
    }
    fs.writeFileSync(gradlePath, gradle, 'utf8');
    console.log(`[configure-android] Synced versionName "${versionName}" in build.gradle`);
  }

  if (fs.existsSync(variablesPath)) {
    let vars = fs.readFileSync(variablesPath, 'utf8');
    const minMatch = vars.match(/minSdkVersion\s*=\s*(\d+)/);
    if (minMatch && Number(minMatch[1]) < 24) {
      vars = vars.replace(/minSdkVersion\s*=\s*\d+/, 'minSdkVersion = 24');
      fs.writeFileSync(variablesPath, vars, 'utf8');
      console.log('[configure-android] Raised minSdkVersion to 24 in variables.gradle');
    }
  }
}

patchManifest();
patchMainActivity();
patchGradle();
