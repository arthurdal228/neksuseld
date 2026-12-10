package com.neksus.eld.driver;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Address;
import android.location.Geocoder;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Bundle;
import android.os.IBinder;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class DriveTrackingService extends Service implements LocationListener {
    private static final String API = "https://neksuseldv1.onrender.com";
    private static final String CHANNEL = "neksus_drive_analyzer";
    private static final int NOTIFICATION_ID = 4200;
    private final ExecutorService network = Executors.newSingleThreadExecutor();
    private final ExecutorService geocoderWorker = Executors.newSingleThreadExecutor();
    private LocationManager locationManager;
    private long lastSentAt = 0L;
    private Location lastMotionLocation;
    private long lastMotionWallMs = 0L;
    private String lastLocationLabel = "";
    private double lastLabelLat = 0;
    private double lastLabelLon = 0;
    private volatile boolean geocodePending = false;

    @Override
    public void onCreate() {
        super.onCreate();
        createChannel();
        startForeground(NOTIFICATION_ID, notification("Waiting for GPS"));
        beginLocationUpdates();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (token().isEmpty() || !hasLocationPermission()) {
            stopSelf();
            return START_NOT_STICKY;
        }
        beginLocationUpdates();
        return START_STICKY;
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void beginLocationUpdates() {
        if (!hasLocationPermission()) return;
        if (locationManager == null) locationManager = getSystemService(LocationManager.class);
        if (locationManager == null) return;
        try {
            locationManager.removeUpdates(this);
            boolean gpsEnabled = locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER);
            boolean networkEnabled = locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
            if (gpsEnabled) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 3000L, 0f, this);
            }
            if (networkEnabled) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 5000L, 0f, this);
            }
            // PASSIVE also observes fixes injected through fused/mock providers used by test tools.
            try {
                locationManager.requestLocationUpdates(LocationManager.PASSIVE_PROVIDER, 2500L, 0f, this);
            } catch (Exception ignored) {}
            Location last = locationManager.getLastKnownLocation(LocationManager.GPS_PROVIDER);
            if (last == null) last = locationManager.getLastKnownLocation(LocationManager.NETWORK_PROVIDER);
            if (last == null) last = locationManager.getLastKnownLocation(LocationManager.PASSIVE_PROVIDER);
            if (last != null) onLocationChanged(last);
        } catch (SecurityException ignored) {
            stopSelf();
        }
    }

    @Override
    public void onLocationChanged(Location location) {
        if (location == null) return;
        long now = System.currentTimeMillis();
        // Calculate movement immediately. Reverse geocoding must never block DR detection.
        double effectiveSpeedMps = effectiveSpeedMps(location);
        String locationText = cachedLocationText(location.getLatitude(), location.getLongitude());
        persistLocation(location, locationText, effectiveSpeedMps);
        scheduleReverseGeocode(location.getLatitude(), location.getLongitude());
        double mph = effectiveSpeedMps * 2.2369362921;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm != null) nm.notify(NOTIFICATION_ID, notification(String.format(Locale.US, "GPS active · %.1f mph", mph)));
        if (now - lastSentAt < 2500L) return;
        lastSentAt = now;
        String auth = token();
        if (auth.isEmpty()) return;
        network.execute(() -> sendTelemetry(auth, location, locationText, effectiveSpeedMps));
    }

    private double effectiveSpeedMps(Location current) {
        double reported = current.hasSpeed() ? Math.max(0, current.getSpeed()) : 0;
        double derived = 0;
        long currentWall = System.currentTimeMillis();
        if (lastMotionLocation != null) {
            long dtMs = currentWall - lastMotionWallMs;
            if (dtMs >= 1000L && dtMs <= 120000L) {
                float meters = lastMotionLocation.distanceTo(current);
                double candidate = meters / (dtMs / 1000.0);
                // Ignore impossible coordinate jumps, but accept mock/provider movement with no speed field.
                if (candidate >= 0 && candidate <= 80.0) derived = candidate;
            }
        }
        if (lastMotionLocation == null || currentWall >= lastMotionWallMs) {
            lastMotionLocation = new Location(current);
            lastMotionWallMs = currentWall;
        }
        return Math.max(reported, derived);
    }

    private void persistLocation(Location l, String locationText, double effectiveSpeedMps) {
        SharedPreferences.Editor e = getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE).edit();
        e.putLong(MainActivity.PREF_LAST_LAT, Double.doubleToRawLongBits(l.getLatitude()));
        e.putLong(MainActivity.PREF_LAST_LON, Double.doubleToRawLongBits(l.getLongitude()));
        e.putLong(MainActivity.PREF_LAST_ACCURACY, Double.doubleToRawLongBits(l.hasAccuracy() ? l.getAccuracy() : 0));
        e.putLong(MainActivity.PREF_LAST_SPEED, Double.doubleToRawLongBits(effectiveSpeedMps));
        e.putLong(MainActivity.PREF_LAST_LOCATION_TIME, System.currentTimeMillis());
        e.putString(MainActivity.PREF_LAST_LOCATION_TEXT, locationText);
        e.apply();
    }

    private String cachedLocationText(double lat, double lon) {
        if (!lastLocationLabel.isEmpty() && Math.abs(lat - lastLabelLat) < 0.02 && Math.abs(lon - lastLabelLon) < 0.02) {
            return lastLocationLabel;
        }
        SharedPreferences prefs = getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE);
        String saved = prefs.getString(MainActivity.PREF_LAST_LOCATION_TEXT, "");
        double savedLat = Double.longBitsToDouble(prefs.getLong(MainActivity.PREF_LAST_LAT, Double.doubleToLongBits(0)));
        double savedLon = Double.longBitsToDouble(prefs.getLong(MainActivity.PREF_LAST_LON, Double.doubleToLongBits(0)));
        if (saved != null && !saved.trim().isEmpty() && Math.abs(lat - savedLat) < 0.02 && Math.abs(lon - savedLon) < 0.02) {
            return saved;
        }
        return "Location unavailable";
    }

    private void scheduleReverseGeocode(double lat, double lon) {
        if (geocodePending) return;
        if (!lastLocationLabel.isEmpty() && Math.abs(lat - lastLabelLat) < 0.003 && Math.abs(lon - lastLabelLon) < 0.003) return;
        geocodePending = true;
        geocoderWorker.execute(() -> {
            try {
                String label = reverseGeocode(lat, lon);
                if (!label.isEmpty()) {
                    lastLocationLabel = label;
                    lastLabelLat = lat;
                    lastLabelLon = lon;
                    getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE).edit()
                            .putString(MainActivity.PREF_LAST_LOCATION_TEXT, label).apply();
                }
            } finally {
                geocodePending = false;
            }
        });
    }

    private String reverseGeocode(double lat, double lon) {
        try {
            if (!Geocoder.isPresent()) return "";
            Geocoder geocoder = new Geocoder(this, Locale.US);
            List<Address> list = geocoder.getFromLocation(lat, lon, 1);
            if (list == null || list.isEmpty()) return "";
            Address a = list.get(0);
            String city = a.getLocality();
            if (city == null || city.trim().isEmpty()) city = a.getSubAdminArea();
            if (city == null || city.trim().isEmpty()) city = a.getFeatureName();
            String state = a.getAdminArea();
            StringBuilder b = new StringBuilder();
            if (city != null && !city.trim().isEmpty()) b.append(city.trim());
            if (state != null && !state.trim().isEmpty()) {
                if (b.length() > 0) b.append(", ");
                b.append(state.trim());
            }
            return b.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    private String token() {
        return getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE).getString(MainActivity.PREF_TOKEN, "");
    }

    private double odometer() {
        SharedPreferences p = getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE);
        return Double.longBitsToDouble(p.getLong(MainActivity.PREF_ODOMETER, Double.doubleToLongBits(0)));
    }

    private String autoStopStatus() {
        String v = getSharedPreferences(MainActivity.PREFS, MODE_PRIVATE).getString(MainActivity.PREF_AUTO_STOP_STATUS, "ON");
        return "OFF".equalsIgnoreCase(v) ? "OFF" : "ON";
    }

    private void sendTelemetry(String auth, Location l, String locationText, double effectiveSpeedMps) {
        HttpURLConnection conn = null;
        try {
            JSONObject body = new JSONObject();
            body.put("latitude", l.getLatitude());
            body.put("longitude", l.getLongitude());
            body.put("accuracy_meters", l.hasAccuracy() ? l.getAccuracy() : 0);
            body.put("speed_mps", effectiveSpeedMps);
            body.put("auto_stop_status", autoStopStatus());
            body.put("odometer_miles", odometer());
            body.put("location_text", locationText);
            body.put("recorded_at", isoTime(System.currentTimeMillis()));
            byte[] data = body.toString().getBytes(StandardCharsets.UTF_8);
            conn = (HttpURLConnection) new URL(API + "/v1/driver/telemetry").openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Authorization", "Bearer " + auth);
            conn.setRequestProperty("Content-Type", "application/json");
            conn.setRequestProperty("Accept", "application/json");
            conn.setFixedLengthStreamingMode(data.length);
            try (OutputStream os = conn.getOutputStream()) { os.write(data); }
            int code = conn.getResponseCode();
            if (code == 401) stopSelf();
        } catch (Exception ignored) {
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private String isoTime(long millis) {
        SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        return f.format(new Date(millis));
    }

    private void createChannel() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel c = new NotificationChannel(CHANNEL, "Dealer ELD drive analyzer", NotificationManager.IMPORTANCE_LOW);
        c.setSound(null, null);
        c.setDescription("GPS movement analyzer used to create automatic driving records");
        nm.createNotificationChannel(c);
    }

    private Notification notification(String text) {
        Intent open = new Intent(this, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(this, 20, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_neksus_logo)
                .setContentTitle("Dealer ELD Drive Analyzer")
                .setContentText(text)
                .setContentIntent(pi)
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_SERVICE)
                .build();
    }

    @Override
    public void onProviderEnabled(String provider) {}
    @Override
    public void onProviderDisabled(String provider) {}
    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {}

    @Override
    public void onDestroy() {
        if (locationManager != null) {
            try { locationManager.removeUpdates(this); } catch (SecurityException ignored) {}
        }
        network.shutdownNow();
        geocoderWorker.shutdownNow();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
