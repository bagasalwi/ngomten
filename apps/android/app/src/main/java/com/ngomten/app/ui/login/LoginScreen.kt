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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.ngomten.app.R
import com.ngomten.app.data.Session
import com.ngomten.app.ui.LocalSession
import com.ngomten.app.ui.components.PrimaryButton
import com.ngomten.app.ui.theme.NgomtenTheme
import kotlinx.coroutines.launch

private enum class Step { Password, Code, Setup }

@Composable
fun LoginScreen() {
    val session = LocalSession.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current

    var server by rememberSaveable { mutableStateOf("") }
    var username by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var step by rememberSaveable { mutableStateOf(Step.Password) }
    var setupPath by rememberSaveable { mutableStateOf("/amankan-akun") }
    var error by rememberSaveable { mutableStateOf<String?>(null) }
    var busy by rememberSaveable { mutableStateOf(false) }

    LaunchedEffect(Unit) { if (server.isEmpty()) server = session.server().removePrefix("https://") }

    fun handle(result: Session.LoginResult) {
        busy = false
        when (result) {
            Session.LoginResult.Done -> Unit
            Session.LoginResult.NeedsCode -> { step = Step.Code; error = null }
            is Session.LoginResult.NeedsAccountSetup -> { step = Step.Setup; setupPath = result.path }
            is Session.LoginResult.Failed -> error = result.message
        }
    }

    Column(
        Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).safeDrawingPadding().imePadding()
            .verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 32.dp),
        verticalArrangement = Arrangement.spacedBy(28.dp),
    ) {
        Spacer(Modifier.height(24.dp))
        Box(Modifier.size(64.dp).background(androidx.compose.ui.graphics.Color(0xFF1A1A1A), RoundedCornerShape(16.dp)), contentAlignment = Alignment.Center) {
            Icon(painterResource(R.drawable.ic_launcher_foreground), contentDescription = null, tint = androidx.compose.ui.graphics.Color.Unspecified, modifier = Modifier.size(64.dp))
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                when (step) { Step.Password -> "Masuk ke Ngomten"; Step.Code -> "Verifikasi dua langkah"; Step.Setup -> "Amankan akun dulu" },
                style = MaterialTheme.typography.displaySmall,
            )
            Text(
                when (step) {
                    Step.Password -> "Dari link ke Reels, carousel, dan caption. Semua dari HP."
                    Step.Code -> "Isi kode 6 angka dari aplikasi autentikator, atau kode pemulihan."
                    Step.Setup -> "Akun ini perlu password sendiri atau verifikasi dua langkah. Selesaikan di web, lalu masuk lagi di sini."
                },
                style = MaterialTheme.typography.bodyLarge,
                color = NgomtenTheme.colors.mutedForeground,
            )
        }

        when (step) {
            Step.Password -> Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Field("Alamat server", server, { server = it }, keyboard = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Next))
                Field("Email atau username", username, { username = it }, keyboard = KeyboardOptions(keyboardType = KeyboardType.Email, imeAction = ImeAction.Next))
                Field("Password", password, { password = it }, password = true, keyboard = KeyboardOptions(keyboardType = KeyboardType.Password, imeAction = ImeAction.Done))
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = {
                        scope.launch { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(session.server() + "/lupa-password"))) }
                    }) { Text("Lupa password?") }
                }
                PrimaryButton(
                    "Masuk",
                    onClick = { busy = true; error = null; scope.launch { handle(session.login(server, username, password)) } },
                    enabled = server.isNotBlank() && username.isNotBlank() && password.isNotBlank(),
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
                    scope.launch { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(session.server() + setupPath))) }
                }, modifier = Modifier.fillMaxWidth())
                TextButton(onClick = { step = Step.Password; password = "" }) { Text("Masuk lagi") }
            }
        }

        Row(
            Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant, RoundedCornerShape(16.dp)).padding(14.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(Icons.Outlined.Shield, contentDescription = null)
            Text("Ngomten bisa dipasang di server sendiri. Isi alamat server workspace kamu.", style = MaterialTheme.typography.bodySmall, color = NgomtenTheme.colors.mutedForeground)
        }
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
        visualTransformation = if (password) PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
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
