import { useEffect } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import { estImageCapturee, SOURCE_CAPTURE } from '../../domain/capture';

const DELAI_MS = 15_000;

/** Dessine le document en image dans une page invisible et locale ; rend null en cas d'échec. */
export function Capture({ html, largeur, onFini }: { html: string; largeur: number; onFini: (image: string | null) => void }) {
  useEffect(() => {
    const t = setTimeout(() => onFini(null), DELAI_MS);
    return () => clearTimeout(t);
  }, [onFini]);
  const script = `<script>${SOURCE_CAPTURE}
window.onload = function () { capturerDocument(document, ${largeur}, function (r) { window.ReactNativeWebView.postMessage(r || ''); }); };</script></body>`;
  return (
    <View style={{ width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView
        source={{ html: html.replace('</body>', () => script) }}
        originWhitelist={['about:*', 'data:*']}
        onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:') || r.url.startsWith('data:')}
        onMessage={(e) => onFini(estImageCapturee(e.nativeEvent.data) ? e.nativeEvent.data : null)}
      />
    </View>
  );
}
