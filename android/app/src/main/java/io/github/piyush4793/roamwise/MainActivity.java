package io.github.piyush4793.roamwise;

import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        View decor = getWindow().getDecorView();
        int safeTypes = WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout();

        // Bound the entire WebView, including body portals, rather than relying
        // on every full-screen overlay to apply CSS safe-area padding.
        ViewCompat.setOnApplyWindowInsetsListener(decor, (view, insets) -> {
            Insets safe = insets.getInsets(safeTypes);
            Insets ime = insets.getInsets(WindowInsetsCompat.Type.ime());
            boolean keyboardOverlaysWebView =
                (getWindow().getAttributes().softInputMode & WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST) ==
                WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
            boolean keyboardVisible = !keyboardOverlaysWebView && insets.isVisible(WindowInsetsCompat.Type.ime());
            view.setPadding(safe.left, safe.top, safe.right, keyboardVisible ? Math.max(safe.bottom, ime.bottom) : safe.bottom);

            // Zero, don't consume: WebView must also learn when the safe area
            // disappears (rotation/keyboard), without applying it a second time.
            WindowInsetsCompat.Builder remaining = new WindowInsetsCompat.Builder(insets).setInsets(safeTypes, Insets.NONE);
            if (keyboardOverlaysWebView) {
                // Match Capacitor's adjustNothing policy: newer WebViews would
                // otherwise shrink their visual viewport despite this mode.
                remaining.setInsets(WindowInsetsCompat.Type.ime(), Insets.NONE).setVisible(WindowInsetsCompat.Type.ime(), false);
            }
            return remaining.build();
        });
        ViewCompat.requestApplyInsets(decor);
    }
}
