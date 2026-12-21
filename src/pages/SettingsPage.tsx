import * as React from 'react';
import { LogOut, Eye, EyeOff, FileText, Shield, Info } from 'lucide-react';
import { useAuth } from '../hooks/useAuth.tsx';
import { useTheme } from '../hooks/useTheme.ts';
import { apiFetch } from '../lib/api.ts';
import { getErrorMessage, roleLabel } from '../lib/utils.ts';
import { Button } from '../components/ui/button.tsx';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/ui/card.tsx';
import { Input, Label, Textarea } from '../components/ui/input.tsx';
import { ErrorBanner } from '../components/ui/feedback.tsx';
import { useToast } from '../components/ui/toast.tsx';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { PWAInstallButton } from '../components/PWAInstallButton.tsx';
import { BrandAccentPicker } from '../components/BrandAccentPicker.tsx';
import { DEFAULT_BRAND_ACCENT, applyBrandAccent, normalizeBrandAccent } from '../lib/brandAccent.ts';

interface SettingsPageProps {
  onOpenAbout: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

export function SettingsPage({ onOpenAbout, onOpenTerms, onOpenPrivacy }: SettingsPageProps) {
  const { employee, company, role, updatePassword, refreshProfile, signOut } = useAuth();
  const { theme } = useTheme();
  const { showSuccess, showError } = useToast();
  const { canInstall } = usePWAInstall();

  const [phone, setPhone] = React.useState(employee?.phone || '');
  const [address, setAddress] = React.useState(employee?.address || '');
  const [emergencyContact, setEmergencyContact] = React.useState(employee?.emergency_contact || '');
  const [savingProfile, setSavingProfile] = React.useState(false);

  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showNewPwd, setShowNewPwd] = React.useState(false);
  const [savingPwd, setSavingPwd] = React.useState(false);
  const [pwdError, setPwdError] = React.useState('');

  const [emailNotifications, setEmailNotifications] = React.useState<boolean>(
    employee?.email_notifications ?? true
  );
  const [savingNotif, setSavingNotif] = React.useState(false);

  const isOwner = role === 'company_owner';
  const savedAccent = normalizeBrandAccent(company?.brand_color || DEFAULT_BRAND_ACCENT);
  const savedAccentRef = React.useRef(savedAccent);
  const [brandColor, setBrandColor] = React.useState(savedAccent);
  const [savingBrand, setSavingBrand] = React.useState(false);

  React.useEffect(() => {
    setPhone(employee?.phone || '');
    setAddress(employee?.address || '');
    setEmergencyContact(employee?.emergency_contact || '');
    setEmailNotifications(employee?.email_notifications ?? true);
  }, [employee]);

  React.useEffect(() => {
    savedAccentRef.current = savedAccent;
    setBrandColor(savedAccent);
  }, [savedAccent]);

  // Revert unsaved live color preview if the Owner leaves Settings without saving
  React.useEffect(() => {
    return () => {
      applyBrandAccent(savedAccentRef.current);
    };
  }, []);

  const handleSaveBrandAccent = async () => {
    if (!isOwner) return;
    const normalized = normalizeBrandAccent(brandColor);
    setSavingBrand(true);
    try {
      await apiFetch('/api/workspace', {
        method: 'PATCH',
        body: JSON.stringify({ brand_color: normalized }),
      });
      savedAccentRef.current = normalized;
      applyBrandAccent(normalized, { persist: true });
      await refreshProfile();
      showSuccess('Company brand accent updated for your workspace.');
    } catch (err) {
      applyBrandAccent(savedAccentRef.current);
      setBrandColor(savedAccentRef.current);
      showError(getErrorMessage(err));
    } finally {
      setSavingBrand(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!employee) return;
    setSavingProfile(true);
    try {
      await apiFetch(`/api/employees/${employee.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          phone,
          address,
          emergency_contact: emergencyContact,
        }),
      });
      await refreshProfile();
      showSuccess('Personal contact details updated.');
    } catch (err) {
      showError(getErrorMessage(err));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');
    if (newPassword.length < 8) {
      setPwdError('New password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwdError('Passwords do not match.');
      return;
    }
    setSavingPwd(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      showSuccess('Password updated successfully.');
    } catch (err) {
      setPwdError(getErrorMessage(err));
    } finally {
      setSavingPwd(false);
    }
  };

  const handleToggleNotifications = async (checked: boolean) => {
    setEmailNotifications(checked);
    setSavingNotif(true);
    try {
      await apiFetch('/api/auth/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ email_notifications: checked }),
      });
      showSuccess('Notification preference saved.');
    } catch {
      try {
        localStorage.setItem('peoplora-email-notif', checked ? '1' : '0');
      } catch {
        // Ignore
      }
      showSuccess('Notification preference saved locally.');
    } finally {
      setSavingNotif(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-[#100B13] dark:text-white">
          Account Settings
        </h1>
        <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-0.5">
          Manage your profile, password, appearance, notifications, and legal policies.
        </p>
      </div>

      {/* Personal Profile */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Personal profile</CardTitle>
            <CardDescription>
              {employee?.full_name} · {employee?.employee_code} · {role ? roleLabel(role) : ''} · {company?.name}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label>Work email</Label>
                <Input value={employee?.email || ''} disabled />
              </div>
              <div>
                <Label htmlFor="set-phone">Phone number</Label>
                <Input
                  id="set-phone"
                  placeholder="+91 98765 43210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <Label htmlFor="set-address">Address</Label>
                <Textarea
                  id="set-address"
                  className="min-h-[72px]"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="set-emergency">Emergency contact</Label>
                <Textarea
                  id="set-emergency"
                  className="min-h-[72px]"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                />
              </div>
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={savingProfile}>
                {savingProfile ? 'Saving...' : 'Save profile'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Change Password */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Change password</CardTitle>
            <CardDescription>Update the password used to sign in to your account.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
            {pwdError && <ErrorBanner message={pwdError} />}
            <div>
              <Label htmlFor="set-new-pwd">New password</Label>
              <div className="relative">
                <Input
                  id="set-new-pwd"
                  type={showNewPwd ? 'text' : 'password'}
                  required
                  minLength={8}
                  placeholder="Minimum 8 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="pr-10"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((p) => !p)}
                  aria-label={showNewPwd ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#29101F]/50 dark:text-[#F2C9D8]/50 cursor-pointer"
                >
                  {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <Label htmlFor="set-confirm-pwd">Confirm new password</Label>
              <Input
                id="set-confirm-pwd"
                type="password"
                required
                minLength={8}
                placeholder="Re-enter new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <Button type="submit" variant="secondary" disabled={savingPwd}>
              {savingPwd ? 'Updating...' : 'Update password'}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Theme & Notification Preferences */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Appearance</CardTitle>
              <CardDescription>
                Currently in <span className="capitalize font-medium text-[#100B13] dark:text-white">{theme}</span> mode.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-[#29101F]/70 dark:text-[#F2C9D8]/70 leading-relaxed">
              Pull the hanging cord switch on the top-right edge of the screen downward at any time to switch smoothly between Light and Dark mode. Your preference is saved automatically on this device.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Notification preference</CardTitle>
              <CardDescription>Control leave and salary updates in your account.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={emailNotifications}
                disabled={savingNotif}
                onChange={(e) => void handleToggleNotifications(e.target.checked)}
                className="mt-1 brand-accent-checkbox"
              />
              <span>
                <span className="font-medium text-[#100B13] dark:text-white block">
                  Receive workspace notifications
                </span>
                <span className="text-xs text-[#29101F]/60 dark:text-[#F2C9D8]/60">
                  Updates for leave approvals, announcements, and salary slip availability.
                </span>
              </span>
            </label>
          </CardContent>
        </Card>
      </div>

      {/* Company Branding */}
      <Card>
        <CardHeader>
          <div>
            <CardTitle>Company branding</CardTitle>
            <CardDescription>
              {isOwner
                ? `Customize the accent color applied across ${company?.name || 'your company'} for all Owners, HR/Admins, and Employees.`
                : `Active accent color for ${company?.name || 'your company'}. Only the Company Owner can change branding.`}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <BrandAccentPicker
            id="settings-brand-accent"
            label="Workspace brand accent"
            value={brandColor}
            readOnly={!isOwner}
            showPreview
            showReset={isOwner}
            onChange={(nextHex) => {
              setBrandColor(nextHex);
              applyBrandAccent(nextHex);
            }}
          />
          {isOwner && (
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
              {brandColor !== savedAccent && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={savingBrand}
                  onClick={() => {
                    setBrandColor(savedAccent);
                    applyBrandAccent(savedAccent);
                  }}
                >
                  Revert
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={savingBrand || brandColor === savedAccent}
                onClick={() => void handleSaveBrandAccent()}
              >
                {savingBrand ? 'Saving...' : 'Save brand accent'}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {canInstall && (
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Install app</CardTitle>
              <CardDescription>
                Add PEOPLORA to your device for faster launch and full-screen access. No sensitive HR data is cached offline.
              </CardDescription>
            </div>
            <PWAInstallButton variant="settings" className="shrink-0" />
          </CardHeader>
        </Card>
      )}

      {/* Account Management Policy */}
      <Card>
        <CardHeader>
          <div className="flex items-start gap-2.5">
            <Shield className="h-4 w-4 mt-0.5 text-[var(--brand-accent-text,#7b1d44)] shrink-0" />
            <div>
              <CardTitle>Account security &amp; deletion policy</CardTitle>
              <CardDescription>
                Role-based protections safeguard your company workspace and historical HR records.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-2 text-xs text-[#29101F]/72 dark:text-[#F2C9D8]/75 leading-relaxed">
          {role === 'company_owner' ? (
            <>
              <p>
                As the <strong>Company Owner</strong>, you can manage HR/Admin and Employee accounts inside your workspace. Employee removals use safe archiving so attendance, leave, payroll, and audit logs remain preserved.
              </p>
              <p>
                Deleting or deactivating the last active Company Owner account is blocked automatically. Removing a Company Owner requires transferring ownership through a separate secure verification process.
              </p>
            </>
          ) : role === 'hr_admin' ? (
            <>
              <p>
                As an <strong>HR/Admin</strong>, you can edit, deactivate, and archive Employee accounts according to company permissions. HR/Admin and Company Owner accounts can only be managed by the Company Owner.
              </p>
              <p>
                To deactivate or remove your own company account, contact your Company Owner.
              </p>
            </>
          ) : (
            <p>
              Employees cannot delete their own company accounts or other users. If you need your account updated or deactivated, please contact your HR/Admin or Company Owner.
            </p>
          )}
        </CardContent>
      </Card>

      {/* Legal & Session */}
      <Card>
        <CardContent className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-5 text-xs font-medium">
            <button
              type="button"
              onClick={onOpenAbout}
              className="inline-flex items-center gap-1.5 text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
            >
              <Info className="h-3.5 w-3.5" />
              About PEOPLORA
            </button>
            <button
              type="button"
              onClick={onOpenTerms}
              className="inline-flex items-center gap-1.5 text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              Terms &amp; Conditions
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="inline-flex items-center gap-1.5 text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer"
            >
              <Shield className="h-3.5 w-3.5" />
              Privacy Policy
            </button>
          </div>
          <Button variant="outline" size="sm" onClick={() => void signOut()}>
            <LogOut className="h-4 w-4" />
            Sign out
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
