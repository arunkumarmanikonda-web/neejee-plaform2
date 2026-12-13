package com.neejee.mobile;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import android.os.Bundle;
import android.widget.Toast;
import androidx.browser.customtabs.CustomTabsIntent;
import com.google.androidbrowserhelper.trusted.TwaProviderPicker;

public final class WebsiteCheckout extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Uri link = getIntent().getData();
        if (state == null && link != null && "neejee-checkout".equals(link.getScheme())
                && "www.neejee.com".equals(link.getEncodedAuthority())
                && isCheckoutPath(link.getEncodedPath())) {
            Uri website = link.buildUpon().scheme("https").clearQuery().fragment(null).build();
            Uri.Builder destination = website.buildUpon();
            for (String name : link.getQueryParameterNames()) {
                if (!"njContext".equals(name)) {
                    for (String value : link.getQueryParameters(name)) destination.appendQueryParameter(name, value);
                }
            }
            destination.appendQueryParameter("njContext", "checkout-browser");
            // Sharing the shop's browser provider preserves the guest bag and account session.
            CustomTabsIntent browser = new CustomTabsIntent.Builder().build();
            browser.intent.setPackage(TwaProviderPicker.pickProvider(getPackageManager()).provider);
            try {
                browser.launchUrl(this, destination.build());
            } catch (ActivityNotFoundException e) {
                Toast.makeText(this, "Enable your browser to continue to checkout.", Toast.LENGTH_LONG).show();
            }
        }
        finish();
    }

    static boolean isCheckoutPath(String path) {
        return "/checkout".equals(path) || "/checkout/sample".equals(path) || "/payment".equals(path);
    }
}
