package com.neejee.mobile;

import android.app.Activity;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputFilter;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.*;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class ShopSearch extends Activity {
    private final ExecutorService requests = Executors.newFixedThreadPool(2);
    private final ExecutorService images = Executors.newFixedThreadPool(3);
    private volatile int generation;
    private Uri origin;
    private EditText field;
    private LinearLayout results;
    private TextView status;
    private String submitted = "";
    private static final int INK = Color.rgb(43,37,31), WINE = Color.rgb(115,52,53);

    private int dp(int size) { return Math.round(getResources().getDisplayMetrics().density * size); }
    private TextView label(String text, int size) {
        TextView view = new TextView(this);
        view.setText(text); view.setTextSize(size); view.setTextColor(INK);
        return view;
    }
    private Button button(String text, Runnable action) {
        Button view = new Button(this);
        view.setAllCaps(false); view.setText(text); view.setTextColor(WINE);
        view.setOnClickListener(v -> action.run());
        return view;
    }
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        // Only Home can launch this private activity and it passes its validated storefront origin.
        String host = getIntent().getStringExtra("origin");
        origin = Uri.parse(host == null ? Origin.SHOP : host);
        ScrollView page = new ScrollView(this);
        page.setBackgroundColor(Color.rgb(249,245,234));
        page.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        LinearLayout body = new LinearLayout(this);
        body.setPadding(dp(18),dp(12),dp(18),dp(18));
        body.setOrientation(LinearLayout.VERTICAL);
        body.setFocusableInTouchMode(true);
        page.addView(body); setContentView(page);
        body.addView(button("Back to the shop", this::finish));
        TextView title = label("Search the collection",28);
        title.setTypeface(Typeface.SERIF); body.addView(title);
        field = new EditText(this);
        field.setSingleLine(); field.setHint("Product, colour or craft");
        field.setFilters(new InputFilter[]{new InputFilter.LengthFilter(120)});
        field.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        field.setOnEditorActionListener((v, action, event) -> {
            if (action != EditorInfo.IME_ACTION_SEARCH) return false;
            submit(field.getText().toString()); return true;
        });
        body.addView(field);
        body.addView(button("Search", () -> submit(field.getText().toString())));
        LinearLayout shortcuts = new LinearLayout(this);
        for (String query : new String[]{"Saree","Suit","Lamp"}) {
            shortcuts.addView(button(query, () -> { field.setText(query); submit(query); }),
                new LinearLayout.LayoutParams(0,-2,1));
        }
        body.addView(shortcuts);
        status = label("",15);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        body.addView(status);
        results = new LinearLayout(this); results.setOrientation(LinearLayout.VERTICAL);
        body.addView(results);
        if (saved != null) {
            field.setText(saved.getString("draft",""));
            String previous = saved.getString("submitted","");
            if (!previous.isEmpty()) submit(previous);
        }
    }
    private static HttpURLConnection connect(Uri uri) throws IOException {
        HttpURLConnection conn = (HttpURLConnection) new URL(uri.toString()).openConnection();
        conn.setInstanceFollowRedirects(false);
        conn.setConnectTimeout(6500); conn.setReadTimeout(8000);
        return conn;
    }
    private void submit(String raw) {
        String query = raw.trim();
        if (query.length() < 2) { field.setError("Enter at least two characters."); return; }
        field.setError(null);
        InputMethodManager keyboard = (InputMethodManager)getSystemService(Context.INPUT_METHOD_SERVICE);
        if (keyboard != null) keyboard.hideSoftInputFromWindow(field.getWindowToken(),0);
        submitted = query;
        int revision = ++generation;
        results.removeAllViews(); status.setText("Searching for “" + query + "”…");
        Uri url = origin.buildUpon().path("/api/search").appendQueryParameter("q",query).build();
        requests.execute(() -> {
            HttpURLConnection conn = null;
            try {
                conn = connect(url);
                if (conn.getResponseCode() != 200) throw new IOException("Catalogue unavailable");
                StringBuilder data = new StringBuilder();
                try (Reader input = new InputStreamReader(conn.getInputStream(),"UTF-8")) {
                    char[] buffer = new char[4096];
                    int n;
                    while ((n = input.read(buffer)) != -1) {
                        data.append(buffer,0,n);
                        if (data.length() > 1000000) throw new IOException("Catalogue response too large");
                    }
                }
                List<ShopMatch> matches = ShopMatch.parse(data.toString());
                runOnUiThread(() -> {
                    if (revision != generation) return;
                    for (ShopMatch item : matches) render(item, revision);
                    status.setText(results.getChildCount() == 0 ? "No pieces found for “" + query + "”." : "Results for “" + query + "”");
                });
            } catch (Exception error) {
                runOnUiThread(() -> {
                    if (revision != generation) return;
                    status.setText("Couldn’t load the collection.");
                    results.addView(button("Try again",() -> submit(query)));
                    results.addView(button("Open the shop",() -> Home.openShop(this,origin.buildUpon().path("/products").appendQueryParameter("q",query).build())));
                });
            } finally { if (conn != null) conn.disconnect(); }
        });
    }
    private void render(ShopMatch item, int revision) {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL); row.setPadding(0,dp(7),0,dp(7));
        ImageView photo = new ImageView(this); photo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        row.addView(photo,new LinearLayout.LayoutParams(dp(56),dp(68)));
        LinearLayout copy = new LinearLayout(this); copy.setOrientation(LinearLayout.VERTICAL);
        copy.setPadding(dp(12),0,0,0); copy.addView(label(item.title,18)); copy.addView(label(item.detail,14));
        row.addView(copy,new LinearLayout.LayoutParams(0,-2,1));
        row.setFocusable(true); row.setContentDescription(item.title + ". " + item.detail);
        row.setOnClickListener(v -> Home.openShop(this,Uri.parse(origin.toString() + item.path)));
        results.addView(row);
        if (item.photo != null) thumbnail(item.photo,photo,revision);
    }
    private void thumbnail(String source, ImageView photo, int revision) {
        Uri url = origin.buildUpon().path("/_next/image").appendQueryParameter("url",source)
            .appendQueryParameter("w","128").appendQueryParameter("q","75").build();
        images.execute(() -> {
            if (revision != generation) return;
            HttpURLConnection conn = null;
            try {
                conn = connect(url);
                if (conn.getResponseCode() != 200) return;
                try (InputStream input = conn.getInputStream()) {
                    Bitmap bitmap = BitmapFactory.decodeStream(input);
                    if (bitmap != null) runOnUiThread(() -> { if (revision == generation) photo.setImageBitmap(bitmap); });
                }
            } catch (IOException ignored) { /* The result remains usable without its thumbnail. */ }
            finally { if (conn != null) conn.disconnect(); }
        });
    }
    @Override protected void onSaveInstanceState(Bundle state) {
        super.onSaveInstanceState(state);
        state.putString("draft",field.getText().toString()); state.putString("submitted",submitted);
    }
    @Override protected void onDestroy() {
        generation++; requests.shutdownNow(); images.shutdownNow(); super.onDestroy();
    }
}
