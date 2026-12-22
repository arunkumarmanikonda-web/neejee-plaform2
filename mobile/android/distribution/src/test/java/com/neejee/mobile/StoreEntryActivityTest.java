package com.neejee.mobile;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import com.google.androidbrowserhelper.trusted.ManageDataLauncherActivity;
import org.robolectric.RuntimeEnvironment;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class StoreEntryActivityTest {
    @Test public void browserHelperCanToggleSiteSettingsOnLaunch() throws Exception {
        android.app.Application app = RuntimeEnvironment.getApplication();
        ComponentName settings = new ComponentName(app, ManageDataLauncherActivity.class);
        PackageManager packages = app.getPackageManager();
        ActivityInfo info = packages.getActivityInfo(settings, PackageManager.GET_META_DATA);
        assertEquals("https://www.neejee.com",
                info.metaData.getString("android.support.customtabs.trusted.MANAGE_SPACE_URL"));
        for (int state : new int[]{PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                PackageManager.COMPONENT_ENABLED_STATE_ENABLED}) {
            packages.setComponentEnabledSetting(settings, state, PackageManager.DONT_KILL_APP);
            assertEquals(state, packages.getComponentEnabledSetting(settings));
        }
    }

    @Test public void opensTheConfiguredStoreFromTheExistingLauncherAlias() throws Exception {
        Intent incoming = new Intent(Intent.ACTION_MAIN)
                .setComponent(new ComponentName("com.neejee.mobile", "com.neejee.mobile.Home"))
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_DOCUMENT)
                .setData(Uri.parse("https://example.org/"));
        StoreEntryActivity entry = Robolectric.buildActivity(StoreEntryActivity.class, incoming)
                .create().get();
        ActivityInfo alias = entry.getPackageManager().getActivityInfo(incoming.getComponent(), 0);
        assertEquals(StoreEntryActivity.class.getName(), alias.targetActivity);
        Intent shop = shadowOf(entry).getNextStartedActivity();
        assertNotNull(shop);
        assertEquals(new ComponentName(entry, LauncherActivity.class), shop.getComponent());
        assertEquals(Intent.FLAG_ACTIVITY_NEW_TASK, shop.getFlags());
        assertNull(shop.getData());
        ActivityInfo launcher = entry.getPackageManager().getActivityInfo(shop.getComponent(),
                PackageManager.GET_META_DATA);
        assertEquals("https://www.neejee.com/?source=neejee-android",
                launcher.metaData.getString("android.support.customtabs.trusted.DEFAULT_URL"));
        assertTrue(entry.isFinishing());
    }
}
