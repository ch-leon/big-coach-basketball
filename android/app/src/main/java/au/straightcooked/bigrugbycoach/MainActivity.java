package au.straightcooked.bigrugbycoach;

import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    /**
     * Full screen that stays full screen. Capacitor's SystemBars (`hidden: true` in
     * capacitor.config.ts) hides the status and nav bars once, at launch. An edge swipe, the
     * notification shade or a trip to another app brought them back for good, taking ~30px of
     * a landscape phone's ~410. Here a swipe shows them for a moment only, and they hide again
     * whenever the game gets the window back.
     */
    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    private void hideSystemBars() {
        Window window = getWindow();
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }
}
