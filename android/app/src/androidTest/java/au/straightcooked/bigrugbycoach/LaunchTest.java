package au.straightcooked.bigrugbycoach;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNotSame;
import static org.junit.Assert.assertTrue;

import android.app.Instrumentation;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.WebView;

import androidx.lifecycle.Lifecycle;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicReference;

import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class LaunchTest {
    private static final String DEBUG_PACKAGE = "au.straightcooked.bigrugbycoach.test";
    private static final String TITLE = "text('[data-nrl-title] h1') === 'BIG COACH'";
    private static final String EMPTY_SLOTS = "[1, 2, 3].every(slot => find(`[data-nrl-slot-${slot}][data-empty]`))";
    private static final String SETUP_STEP_ONE = "visible(find('[data-nrl-setup-step=\"1\"]'))";
    private static final String NO_CAREER_DATA = """
            !Object.keys(localStorage).some(key => key.startsWith('hoops-sim-save-')
                || key.startsWith('hoops-live-match-') || key.startsWith('hoops-sim-devtest')
                || key.startsWith('hoops-sim-roguelite-club:') || key === 'hoops-sim-roguelite-pin:academy')
            """;
    private static final long UI_TIMEOUT_MS = 60_000;

    private static final String DOM = """
            const find = selector => document.querySelector(selector);
            const visible = node => {
                if (!node || getComputedStyle(node).visibility !== 'visible') return false;
                const box = node.getBoundingClientRect();
                return box.width > 0 && box.height > 0 && box.right > 0 && box.bottom > 0
                    && box.left < innerWidth && box.top < innerHeight;
            };
            const text = selector => {
                const node = find(selector);
                return visible(node) ? node.textContent.trim() : '';
            };
            const click = selector => {
                const button = find(selector);
                if (!visible(button) || button.disabled || button.closest('[inert]')
                        || button.getAttribute('aria-disabled') === 'true') return false;
                button.click();
                return true;
            };
            const fill = (selector, value) => {
                const input = find(selector);
                if (!visible(input) || input.disabled) return false;
                input.value = value;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                return input.value === value && input.getAttribute('aria-invalid') === 'false';
            };
            const leagueClub = expected => {
                const selector = '[data-nrl-league-selection] .nrl-league-club-strength > span';
                const label = find(selector);
                if (!label) return false;
                label.scrollIntoView({ block: 'nearest' });
                return text('#nrl-league-selection-title') === 'Choose your league · Season 1'
                    && text(selector) === expected + ' · your club';
            };
            """;

    @Test
    public void launchesAndContinuesSameClubAfterActivityRestart() throws Exception {
        Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();
        Context target = instrumentation.getTargetContext();
        assertEquals("Run against the sideload debug APK", DEBUG_PACKAGE, target.getPackageName());
        assertTrue("Run on a disposable Android emulator",
                "ranchu".equals(Build.HARDWARE) || "goldfish".equals(Build.HARDWARE));

        Intent launch = target.getPackageManager().getLaunchIntentForPackage(DEBUG_PACKAGE);
        assertNotNull("The debug APK has no launcher activity", launch);
        String club = JSONObject.quote("APK Test " + UUID.randomUUID().toString().substring(0, 8));

        WebView firstView;
        ActivityScenario<MainActivity> first = ActivityScenario.launch(launch);
        try (first) {
            firstView = webView(first);
            waitFor(firstView, "initial title or club setup", SETUP_STEP_ONE + " || " + TITLE);
            requireEmptyStorage(firstView);
            // A clean launch opens slot 1's setup directly. Back shows the title and all slots.
            if ("true".equals(evaluate(firstView, SETUP_STEP_ONE))) {
                waitFor(firstView, "Back to title slots", "click('[data-nrl-back]')");
            }
            waitFor(firstView, "Big Coach title", TITLE);
            assertEquals("All three slots must be empty on the disposable emulator", "true",
                    evaluate(firstView, EMPTY_SLOTS));
            waitFor(firstView, "Settings before any career", "click('[data-nrl-settings]')");
            waitFor(firstView, "studio links in title Settings", """
                    ['privacy', 'support'].every(path => {
                        const link = find('[data-' + path + '-link]');
                        return visible(link) && link.href === 'https://straightcooked.com/' + path
                            && link.target === '_blank' && link.relList.contains('noopener');
                    })
                    """);
            waitFor(firstView, "close title Settings", "click('.nrl-settings-modal .nrl-screen-x')");
            requireEmptyStorage(firstView);
            waitFor(firstView, "open empty slot 1", "click('[data-nrl-slot-1][data-empty] [data-nrl-new-1]')");
            waitFor(firstView, "name the new club", "fill('[data-nrl-form-1] [data-nrl-clubname]', " + club + ")");
            waitFor(firstView, "Next in club setup", "click('[data-nrl-next]')");
            requireEmptyStorage(firstView);
            waitFor(firstView, "Start season", "click('[data-nrl-start]')");
            waitFor(firstView, "new club at league selection", "leagueClub(" + club + ")");

            first.moveToState(Lifecycle.State.CREATED);
            assertEquals("The activity must stop before closing", Lifecycle.State.CREATED, first.getState());
        }
        assertEquals("The first activity must be destroyed", Lifecycle.State.DESTROYED, first.getState());

        try (ActivityScenario<MainActivity> relaunched = ActivityScenario.launch(launch)) {
            WebView secondView = webView(relaunched);
            assertNotSame("Relaunch must use a new WebView", firstView, secondView);
            waitFor(secondView, "saved club on the relaunched title",
                    TITLE + " && text('[data-nrl-slot-label-1]') === " + club);
            waitFor(secondView, "Continue in slot 1", "click('[data-nrl-continue-1]')");
            waitFor(secondView, "same club resumed at league selection", "leagueClub(" + club + ")");
        }
    }

    private static void requireEmptyStorage(WebView view) throws Exception {
        assertEquals("Career data already exists. Use a fresh disposable emulator.", "true",
                evaluate(view, NO_CAREER_DATA));
    }

    private static WebView webView(ActivityScenario<MainActivity> scenario) {
        AtomicReference<WebView> view = new AtomicReference<>();
        scenario.onActivity(activity -> {
            assertNotNull("Capacitor bridge did not load", activity.getBridge());
            view.set(activity.getBridge().getWebView());
        });
        assertNotNull("Capacitor WebView did not load", view.get());
        return view.get();
    }

    private static void waitFor(WebView view, String step, String expression) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + UI_TIMEOUT_MS;
        String result;
        do {
            result = evaluate(view, expression);
            if ("true".equals(result)) return;
            if (!"false".equals(result) && !"null".equals(result) && result != null) {
                throw new AssertionError(step + " failed in the WebView: " + result);
            }
            SystemClock.sleep(200);
        } while (SystemClock.elapsedRealtime() < deadline);
        String page = evaluate(view, """
                ({ url: location.href, ready: document.readyState, viewport: [innerWidth, innerHeight],
                   title: !!find('[data-nrl-title]'), step: find('[data-nrl-setup-step]')?.dataset.nrlSetupStep,
                   continue: !!find('[data-nrl-continue-1]'), replacement: !!find('[data-nrl-start-confirm]'),
                   league: text('#nrl-league-selection-title'), rotate: visible(find('.nrl-rotate')) })
                """);
        throw new AssertionError("Timed out waiting for " + step + ". WebView: " + page);
    }

    private static String evaluate(WebView view, String expression) throws Exception {
        CompletableFuture<String> result = new CompletableFuture<>();
        String script = "(() => {" + DOM + "try { return (" + expression
                + "); } catch (error) { return String(error); } })()";
        InstrumentationRegistry.getInstrumentation().runOnMainSync(
                () -> view.evaluateJavascript(script, result::complete));
        try {
            return result.get(10, TimeUnit.SECONDS);
        } catch (TimeoutException error) {
            throw new AssertionError("No JavaScript response from the WebView for " + expression, error);
        }
    }
}
