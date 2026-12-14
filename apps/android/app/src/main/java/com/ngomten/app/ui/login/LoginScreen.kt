package com.ngomten.app.ui.login

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.QrCodeScanner
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning
import com.ngomten.app.R
import com.ngomten.app.appLink
import com.ngomten.app.data.Session
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.PrimaryButton
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.launch

private enum class Step { Start, Password, Code, Setup }

/**
 * Masuk: scan the QR code of Masuk di aplikasi on the web (it carries the server, self-hosted
 * included, and signs in at once). Email and password stay as a second way, on the server the app
 * already knows.
 */
@Composable
fun LoginScreen(linkError: String? = null) {
    val session = LocalSession.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var server by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var step by rememberSaveable { mutableStateOf(Step.Start) }
    var setupPath by rememberSaveable { mutableStateOf("/amankan-akun") }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(Unit) { server = session.server() }
    LaunchedEffect(linkError) { if (linkError != null) { error = linkError; step = Step.Start } }

    fun handle(result: Session.LoginResult) {
        busy = false
        when (result) {
            Session.LoginResult.Done -> Unit
            Session.LoginResult.NeedsCode -> { step = Step.Code; error = null }
            is Session.LoginResult.NeedsAccountSetup -> { step = Step.Setup; setupPath = result.path }
            is Session.LoginResult.Failed -> error = result.message
        }
    }

    fun scan() {
        error = null
        val options = GmsBarcodeScannerOptions.Builder().setBarcodeFormats(Barcode.FORMAT_QR_CODE).enableAutoZoom().build()
        GmsBarcodeScanning.getClient(context, options).startScan()
            .addOnSuccessListener { barcode ->
                val link = appLink(barcode.rawValue?.let(Uri::parse))
                if (link == null) { error = "Ini bukan kode masuk Ngomten. Buka Aplikasi Android → Masuk di aplikasi di web."; return@addOnSuccessListener }
                busy = true
                scope.launch { handle(session.loginWithCode(link.server, link.code)) }
            }
            .addOnFailureListener { error = "Pemindai tidak bisa dibuka di HP ini. Pakai email dan password." }
    }

    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding().imePadding()
            .verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.spacedBy(28.dp),
    ) {
        Spacer(Modifier.height(24.dp))
        Box(Modifier.size(64.dp).background(Color(0xFF1A1A1A), RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
            Icon(painterResource(R.drawable.ic_launcher_foreground), contentDescription = null, tint = Color.Unspecified, modifier = Modifier.size(64.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                when (step) { Step.Start, Step.Password -> "Masuk ke Ngomten"; Step.Code -> "Verifikasi dua langkah"; Step.Setup -> "Amankan akun dulu" },
                style = MaterialTheme.typography.displaySmall,
            )
            Text(
                when (step) {
                    Step.Start -> "Pindai kode dari web Ngomten: aplikasi tersambung ke server kamu dan langsung masuk."
                    Step.Password -> "Masuk ke ${server.removePrefix("https://")}."
                    Step.Code -> "Isi kode 6 angka dari aplikasi autentikator, atau kode pemulihan."
                    Step.Setup -> "Akun ini perlu password sendiri atau verifikasi dua langkah. Selesaikan di web, lalu masuk lagi di sini."
                },
                style = MaterialTheme.typography.bodyLarge,
                color = NgomtenTheme.colors.mutedForeground,
            )
        }

        when (step) {
            Step.Start -> Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
                PrimaryButton("Pindai kode QR", onClick = ::scan, loading = busy, modifier = Modifier.fillMaxWidth())
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                Column(
                    Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(16.dp)).padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.QrCodeScanner, contentDescription = null)
                        Text("Cara mendapat kodenya", style = MaterialTheme.typography.titleSmall)
                    }
                    StepLine(1, "Di komputer, buka web Ngomten dan masuk.")
                    StepLine(2, "Buka menu Aplikasi Android, lalu tekan Tampilkan kode QR.")
                    StepLine(3, "Tekan Pindai kode QR di sini dan arahkan kamera ke kodenya.")
                }
                TextButton(onClick = { step = Step.Password; error = null }, modifier = Modifier.align(Alignment.CenterHorizontally)) {
                    Text("Masuk dengan email dan password")
                }
            }
            Step.Password -> Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Field("Email atau username", username, { username = it }, keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next))
                Field("Password", password, { password = it }, password = true, keyboard = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done))
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(onClick = { step = Step.Start; error = null }) { Text("Pakai kode QR") }
                    TextButton(onClick = { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("$server/lupa-password"))) }) { Text("Lupa password?") }
                }
                PrimaryButton(
                    "Masuk",
                    onClick = { busy = true; error = null; scope.launch { handle(session.login(server, username, password)) } },
                    enabled = username.isNotBlank() && password.isNotBlank(),
                    loading = busy,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
            Step.Code -> Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Field("Kode", code, { code = it }, keyboard = KeyboardOptions(keyboardType = KeyboardType.Ascii, imeAction = ImeAction.Done))
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                PrimaryButton(
                    "Lanjut",
                    onClick = { busy = true; error = null; scope.launch { handle(session.submitCode(code)) } },
                    enabled = code.isNotBlank(),
                    loading = busy,
                    modifier = Modifier.fillMaxWidth(),
                )
                TextButton(onClick = { step = Step.Password; code = ""; error = null }) { Text("Kembali") }
            }
            Step.Setup -> Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                PrimaryButton("Buka di browser", onClick = {
                    context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(server + setupPath)))
                }, modifier = Modifier.fillMaxWidth())
                TextButton(onClick = { step = Step.Start; password = "" }) { Text("Masuk lagi") }
            }
        }
    }
}

@Composable
private fun StepLine(number: Int, text: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(24.dp).background(MaterialTheme.colorScheme.primary, CircleShape), contentAlignment = Alignment.Center) {
            Text("$number", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onPrimary)
        }
        Text(text, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
    }
}

@Composable
private fun Field(
    label: String,
    value: String,
    onChange: (String) -> Unit,
    password: Boolean = false,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
) {
    OutlinedTextField(
        value = value,
        onValueChange = onChange,
        label = { Text(label) },
        singleLine = true,
        visualTransformation = if (password) PasswordVisualTransformation() else VisualTransformation.None,
        keyboardOptions = keyboard,
        shape = RoundedCornerShape(14.dp),
        colors = OutlinedTextFieldDefaults.colors(
            focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
            unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
            unfocusedBorderColor = NgomtenTheme.colors.border,
            focusedBorderColor = MaterialTheme.colorScheme.onSurface,
        ),
        modifier = Modifier.fillMaxWidth(),
    )
}
