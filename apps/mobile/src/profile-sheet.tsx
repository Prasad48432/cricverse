import { launchImageLibraryAsync } from "expo-image-picker";
import { useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";

import { DraftPowerInventory } from "./draft-power";
import type { Power } from "./game-api";
import { Portrait, avatarSource } from "./game-art";
import { palette, radius, space } from "./game-design";
import { GameSheet, sheetField } from "./game-sheet";
import { Action, Alert, ui } from "./game-ui";
import type { Credentials, EmailCredentials, PowerInventory, Profile } from "./online";

type ProfileFields = { name: string; avatar?: string | null };
type AccountForm = {
  submit: (values: Credentials & Partial<ProfileFields>, login: boolean) => void;
  reset: () => void;
  startAtSignIn: boolean;
};

const validEmail = (value: string) => /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(value.trim());
const validPassword = (value: string) => Array.from(value).length >= 12;

export function ProfileSheet({ profile, pending, error, onClose, onSave, account, signOut, emailSettings, inventory }: {
  profile?: Profile;
  pending: boolean;
  error?: string;
  onClose?: () => void;
  onSave?: (values: ProfileFields) => void;
  account?: AccountForm;
  signOut?: { submit: () => void; pending: boolean; error?: string };
  emailSettings?: { submit: (values: EmailCredentials) => Promise<Profile>; pending: boolean; error?: string; reset: () => void };
  inventory?: { data?: PowerInventory; error?: string; pending?: { power: Power; quantity: number };
    lastGrant?: { power: Power }; grant: (power: Power) => void };
}) {
  const [name, setName] = useState(profile?.name ?? "");
  const [photo, setPhoto] = useState<string | null | undefined>();
  const [choosing, setChoosing] = useState(false);
  const [photoError, setPhotoError] = useState<string>();
  const [login, setLogin] = useState(account?.startAtSignIn ?? false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [editingEmail, setEditingEmail] = useState(false);
  const [email, setEmail] = useState(profile?.email ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const avatar = photo === undefined ? profile?.avatar : photo;
  const showProfile = !login && !(account && profile);
  const validName = !!name.trim() && !/[\u0000-\u001f\u007f]/.test(name.trim());
  const byUsername = login && /^[a-zA-Z0-9_]{3,24}$/.test(identifier.trim());
  const validCredentials = (byUsername || validEmail(identifier)) && validPassword(password);
  const valid = (!showProfile || validName) && (!account || validCredentials);
  const submitLabel = account ? login ? "Sign in" : "Create account" : "Save profile";
  const title = account ? login ? "Sign in to CRICVERSE" : profile ? "Secure your profile" : "Create your account" : "Profile";
  const busy = pending || signOut?.pending;

  function submit() {
    const values = { name: name.trim(), avatar: photo };
    if (account) {
      const credential = byUsername ? { username: identifier.trim(), password } : { email: identifier.trim(), password };
      account.submit({ ...credential, ...(showProfile && values) }, login);
    } else {
      onSave?.(values);
    }
  }

  async function choosePhoto() {
    setPhotoError(undefined);
    setChoosing(true);
    try {
      const selected = await launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 0.6, base64: true,
      });
      if (selected.canceled) return;
      const image = selected.assets[0]?.base64;
      if (!image || image.length > 8_000_000) {
        setPhotoError("Choose a JPEG, PNG or WebP photo under 6 MB.");
        return;
      }
      setPhoto(image);
    } catch {
      setPhotoError("Could not open your photo library. Try choosing the photo again.");
    } finally {
      setChoosing(false);
    }
  }

  function closeEmail() {
    setCurrentPassword("");
    setEditingEmail(false);
    emailSettings?.reset();
  }

  if (editingEmail && emailSettings) {
    return <GameSheet title={profile?.email ? "Change sign-in email" : "Add sign-in email"}
      onClose={emailSettings.pending ? undefined : closeEmail}
      footer={<Action label="Save email" variant="primary" disabled={emailSettings.pending || !validEmail(email) ||
        email.trim().toLowerCase() === profile?.email || !validPassword(currentPassword)}
        onPress={() => { void emailSettings.submit({ email: email.trim(), password: currentPassword }).then(closeEmail, () => {}); }} />}>
      <Text style={ui.micro}>EMAIL ADDRESS</Text>
      <TextInput value={email} onChangeText={setEmail} accessibilityLabel="Email address" keyboardType="email-address"
        autoCapitalize="none" autoCorrect={false} autoComplete="email" placeholder="you@example.com"
        placeholderTextColor={palette.muted} maxLength={254} style={sheetField} editable={!emailSettings.pending} />
      <Text style={ui.micro}>CURRENT PASSWORD</Text>
      <TextInput value={currentPassword} onChangeText={setCurrentPassword} accessibilityLabel="Current password"
        secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="current-password"
        maxLength={128} style={sheetField} editable={!emailSettings.pending} />
      {emailSettings.error && <Alert>{emailSettings.error}</Alert>}
    </GameSheet>;
  }

  return <GameSheet title={title} onClose={busy ? undefined : onClose}
    footer={<Action label={pending ? "Please wait…" : submitLabel} variant="primary"
      disabled={!valid || busy || choosing} onPress={submit} />}>
    {showProfile && <><View style={styles.avatar}>
      <Portrait name={name.trim() || "?"} source={avatarSource(avatar)} size={68} color={palette.silver} />
      <View style={ui.flex}>
        <Action label={avatar ? "Change photo" : "Add a photo"} compact disabled={busy || choosing}
          onPress={() => { void choosePhoto(); }} />
        {avatar && <Action label="Remove photo" variant="quiet" compact disabled={busy} onPress={() => setPhoto(null)} />}
      </View>
    </View>
    <Text style={ui.micro}>DISPLAY NAME</Text>
    <TextInput value={name} onChangeText={setName} placeholder="Your name" accessibilityLabel="Display name"
      placeholderTextColor={palette.muted} maxLength={24} style={sheetField} editable={!busy} />
    <Text style={ui.micro}>Your name appears in online rooms. A photo is optional.</Text></>}
    {account && <>
      {profile && <View style={styles.avatar}>
        <Portrait name={profile.name} source={avatarSource(profile.avatar)} size={48} />
        <View style={ui.flex}>
          <Text style={ui.text}>{profile.name}</Text>
          <Text style={ui.micro}>Add sign-in credentials to keep your profile and progress across devices.</Text>
        </View>
      </View>}
      <Text style={ui.micro}>{login ? "EMAIL OR USERNAME" : "EMAIL ADDRESS"}</Text>
      <TextInput value={identifier} onChangeText={setIdentifier} accessibilityLabel={login ? "Email or username" : "Email address"}
        keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete={login ? "username" : "email"}
        placeholder={login ? "Your email or original username" : "you@example.com"} placeholderTextColor={palette.muted}
        maxLength={254} style={sheetField} editable={!pending} />
      <Text style={ui.micro}>PASSWORD</Text>
      <TextInput value={password} onChangeText={setPassword} accessibilityLabel="Password"
        secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete={login ? "current-password" : "new-password"}
        placeholder={login ? "Your password" : "At least 12 characters"} placeholderTextColor={palette.muted} maxLength={128}
        style={sheetField} editable={!pending} onSubmitEditing={() => { if (valid && !pending && !choosing) submit(); }} />
      {!profile && <Action label={login ? "Create a new account" : "Already have an account? Sign in"}
        variant="quiet" disabled={pending || choosing} onPress={() => { setLogin(!login); setPassword(""); account.reset(); }} />}
    </>}
    {inventory && <View style={styles.account}>
      <Text accessibilityRole="header" style={ui.eyebrow}>POWER INVENTORY</Text>
      {inventory.data && <DraftPowerInventory inventory={inventory.data} pending={inventory.pending}
        lastGrant={inventory.lastGrant} onGrant={inventory.grant} />}
      {!inventory.data && !inventory.error && <ActivityIndicator color={palette.accent} accessibilityLabel="Loading inventory" />}
      {inventory.error && <Alert>{inventory.error}</Alert>}
    </View>}
    {emailSettings && <View style={styles.account}>
      <Text style={ui.eyebrow}>SIGN-IN DETAILS</Text>
      {profile?.email && <Text style={ui.text}>{profile.email}</Text>}
      {profile?.username && <Text style={ui.micro}>Username: {profile.username}</Text>}
      <Action label={profile?.email ? "Change email" : "Add an email"} disabled={busy}
        onPress={() => { setEmail(profile?.email ?? ""); setEditingEmail(true); }} />
      {signOut && <Action label={signOut.pending ? "Signing out…" : "Sign out"} variant="quiet" disabled={busy || choosing}
        onPress={signOut.submit} />}
    </View>}
    {(photoError || error || signOut?.error) && <Alert>{photoError || error || signOut?.error}</Alert>}
  </GameSheet>;
}

const styles = StyleSheet.create({
  avatar: { ...ui.row, alignItems: "center", gap: space.md, padding: space.sm, backgroundColor: palette.inset,
    borderRadius: radius.md, borderWidth: 1, borderColor: palette.line },
  account: { marginTop: space.sm, paddingTop: space.md, borderTopColor: palette.line, borderTopWidth: 1, gap: space.xs },
});
