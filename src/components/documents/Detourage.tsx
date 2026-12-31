import { useEffect } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';

import { estImageDetourable, SOURCE_DETOURAGE } from '../../domain/detourage';
import { tr } from '../../i18n';

const DELAI_MS = 15_000;

/** Retire le fond de l'image dans une page invisible et locale ; rend null si aucun tracé n'est trouvé. */
export function Detourage({ image, onFini }: { image: string; onFini: (image: string | null) => void }) {
  const valide = estImageDetourable(image);
  useEffect(() => {
    const t = setTimeout(() => onFini(null), valide ? DELAI_MS : 0);
    return () => clearTimeout(t);
  }, [onFini, valide]);
  if (!valide) return null;
  return (
    <View style={{ width: 1, height: 1, opacity: 0 }} pointerEvents="none">
      <WebView
        source={{
          html: tr`<!doctype html><script>${SOURCE_DETOURAGE}
detourerImage('${image}', function (r) { window.ReactNativeWebView.postMessage(r || ''); });</script>`,
        }}
        originWhitelist={['about:*', 'data:*']}
        onShouldStartLoadWithRequest={(r) => r.url.startsWith('about:') || r.url.startsWith('data:')}
        onMessage={(e) => onFini(estImageDetourable(e.nativeEvent.data) ? e.nativeEvent.data : null)}
      />
    </View>
  );
}
