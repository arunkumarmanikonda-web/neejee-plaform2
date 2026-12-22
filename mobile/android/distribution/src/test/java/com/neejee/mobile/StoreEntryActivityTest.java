package com.neejee.mobile;

import static org.junit.Assert.*;
import static org.robolectric.Shadows.shadowOf;

import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28)
public class StoreEntryActivityTest {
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
