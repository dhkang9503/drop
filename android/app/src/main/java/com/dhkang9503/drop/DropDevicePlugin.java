package com.dhkang9503.drop;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "DropDevice")
public class DropDevicePlugin extends Plugin {
    private AudioManager audio;
    private AudioFocusRequest focusRequest;
    private boolean hasFocus;
    private boolean receiverRegistered;

    private final AudioManager.OnAudioFocusChangeListener focusChanged = change -> {
        if (change < 0) notifyListeners("audioInterrupted", new JSObject());
    };

    private final BroadcastReceiver audioUnplugged = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (hasFocus) notifyListeners("audioInterrupted", new JSObject());
        }
    };

    private final BroadcastReceiver displayOff = new BroadcastReceiver() {
        @Override public void onReceive(Context context, Intent intent) {
            if (!Intent.ACTION_SCREEN_OFF.equals(intent.getAction())) return;
            abandonAudio();
            notifyListeners("screenOff", new JSObject(), true);
        }
    };

    @Override
    public void load() {
        audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        getActivity().runOnUiThread(() -> {
            View decor = getActivity().getWindow().getDecorView();
            ViewCompat.setOnApplyWindowInsetsListener(decor, (view, insets) -> {
                notifyListeners("safeAreaChanged", area(insets), true);
                return insets;
            });
            ViewCompat.requestApplyInsets(decor);
            ContextCompat.registerReceiver(getContext(), audioUnplugged,
                new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY), ContextCompat.RECEIVER_EXPORTED);
            ContextCompat.registerReceiver(getContext(), displayOff,
                new IntentFilter(Intent.ACTION_SCREEN_OFF), ContextCompat.RECEIVER_NOT_EXPORTED);
            receiverRegistered = true;
        });
    }

    private JSObject area(WindowInsetsCompat insets) {
        JSObject result = new JSObject();
        Insets safe = insets == null ? Insets.NONE : insets.getInsetsIgnoringVisibility(
            WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        float density = getContext().getResources().getDisplayMetrics().density;
        result.put("top", Math.ceil(safe.top / density));
        result.put("bottom", Math.ceil(safe.bottom / density));
        return result;
    }

    @PluginMethod
    public void getInsets(PluginCall call) {
        getActivity().runOnUiThread(() -> call.resolve(area(
            ViewCompat.getRootWindowInsets(getActivity().getWindow().getDecorView()))));
    }

    @PluginMethod
    public void requestAudio(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (!hasFocus && audio != null) {
                int result;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    if (focusRequest == null) focusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                        .setAudioAttributes(new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_GAME)
                            .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                        .setWillPauseWhenDucked(true)
                        .setOnAudioFocusChangeListener(focusChanged)
                        .build();
                    result = audio.requestAudioFocus(focusRequest);
                } else {
                    result = audio.requestAudioFocus(focusChanged, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
                }
                hasFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
                if (!hasFocus) notifyListeners("audioInterrupted", new JSObject());
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void releaseAudio(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            abandonAudio();
            call.resolve();
        });
    }

    private void abandonAudio() {
        if (!hasFocus || audio == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) audio.abandonAudioFocusRequest(focusRequest);
        else audio.abandonAudioFocus(focusChanged);
        hasFocus = false;
    }

    @Override
    protected void handleOnPause() {
        super.handleOnPause();
        abandonAudio();
    }

    @Override
    protected void handleOnDestroy() {
        if (receiverRegistered) {
            getContext().unregisterReceiver(displayOff);
            getContext().unregisterReceiver(audioUnplugged);
        }
        super.handleOnDestroy();
    }

    @PluginMethod
    public void savePng(PluginCall call) {
        try {
            File area = new File(getContext().getCacheDir(), "drop-share").getCanonicalFile();
            File file = new File(getContext().getCacheDir(), call.getString("path", "")).getCanonicalFile();
            if (!file.getPath().startsWith(area.getPath() + File.separator) ||
                !file.isFile() || !file.getName().endsWith(".png")) {
                call.reject("Invalid share image");
                return;
            }
        } catch (IOException error) {
            call.reject("Cannot access the share image", error);
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/png")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "DROP.png"));
        startActivityForResult(call, intent, "saveCompleted");
    }

    @ActivityCallback
    private void saveCompleted(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri target = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || target == null) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        try (FileInputStream input = new FileInputStream(new File(getContext().getCacheDir(), call.getString("path", "")));
             OutputStream output = getContext().getContentResolver().openOutputStream(target)) {
            if (output == null) throw new IOException("Missing output stream");
            byte[] buffer = new byte[8192];
            for (int length; (length = input.read(buffer)) != -1;) output.write(buffer, 0, length);
            call.resolve(new JSObject().put("saved", true));
        } catch (IOException | SecurityException error) {
            call.reject("Could not save the image", error);
        }
    }
}
