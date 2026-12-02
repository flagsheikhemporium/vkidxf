// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
package io.quantbias.cockpit;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SecureCredentialsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
