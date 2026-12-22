package com.neejee.mobile;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

public final class StoreEntryActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        // Browser Helper 2.8.0 can finish before opening the shop if it has to
        // restart with new task flags. Give it its final task on the first launch.
        Intent shop = new Intent(this, LauncherActivity.class)
                .setAction(Intent.ACTION_MAIN)
                .addCategory(Intent.CATEGORY_LAUNCHER)
                .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(shop);
        finish();
    }
}
