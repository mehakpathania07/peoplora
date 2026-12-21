import { Dialog } from './ui/dialog.tsx';
import { Button } from './ui/button.tsx';

interface SetupGuideModalProps {
  open: boolean;
  onClose: () => void;
}

const migrations = [
  'supabase/migrations/0001_initial_schema.sql',
  'supabase/migrations/0002_authentication.sql',
  'supabase/migrations/0003_rls_policies.sql',
  'supabase/migrations/0004_indexes_and_constraints.sql',
  'supabase/migrations/0005_user_consents.sql',
  'supabase/migrations/0006_schema_enhancements.sql',
  'supabase/migrations/0007_security_hardening.sql',
  'supabase/migrations/0008_auth_and_rls_audit_hardening.sql',
  'supabase/migrations/0009_workspace_registration_and_company_owner.sql',
  'supabase/migrations/0010_grant_table_privileges.sql',
  'supabase/migrations/0011_invitations.sql',
];

const envVars = [
  { name: 'VITE_SUPABASE_URL', scope: 'Frontend', desc: 'Your Supabase Project URL' },
  { name: 'VITE_SUPABASE_ANON_KEY', scope: 'Frontend', desc: 'Public anon key (safe for browser)' },
  { name: 'SUPABASE_URL', scope: 'Backend', desc: 'Same Supabase Project URL' },
  { name: 'SUPABASE_ANON_KEY', scope: 'Backend', desc: 'Same public anon key' },
  { name: 'APP_URL', scope: 'Backend', desc: 'Public site origin for email verification, invite & reset links' },
  {
    name: 'SUPABASE_SERVICE_ROLE_KEY',
    scope: 'Backend only (required for invites)',
    desc: 'Enables secure single-use invitations and account activation',
  },
  {
    name: 'INVITE_EXPIRY_HOURS',
    scope: 'Backend only (optional)',
    desc: 'Invitation link lifetime in hours (default 72)',
  },
  {
    name: 'RESEND_API_KEY',
    scope: 'Backend only (optional)',
    desc: 'Enables automatic invitation email delivery via Resend',
  },
  {
    name: 'INVITE_FROM_EMAIL',
    scope: 'Backend only (optional)',
    desc: 'Verified sender address used for invitation emails',
  },
];

export function SetupGuideModal({ open, onClose }: SetupGuideModalProps) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="lg"
      title="Connect Supabase to PEOPLORA"
      description="PEOPLORA uses genuine Supabase Authentication and PostgreSQL with Row Level Security. Complete these steps to activate live accounts and data."
    >
      <div className="space-y-6 text-sm text-[#100B13] dark:text-[#F6F1F3]">
        <div>
          <h4 className="font-display font-semibold text-sm mb-2">1. Add environment variables</h4>
          <p className="text-xs text-[#29101F]/70 dark:text-[#F2C9D8]/70 mb-3">
            Add these keys in your project Secrets panel (or local <code className="font-mono">.env</code> file and Vercel project settings), then restart the server.
          </p>
          <div className="border border-[#29101F]/10 dark:border-[#F2C9D8]/14 rounded-lg overflow-hidden divide-y divide-[#29101F]/8 dark:divide-[#F2C9D8]/10">
            {envVars.map((item) => (
              <div key={item.name} className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <code className="font-mono font-medium text-[#100B13] dark:text-white">{item.name}</code>
                <span className="text-[#29101F]/65 dark:text-[#F2C9D8]/65">
                  {item.scope} · {item.desc}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <h4 className="font-display font-semibold text-sm mb-2">2. Run SQL migrations in order</h4>
          <p className="text-xs text-[#29101F]/70 dark:text-[#F2C9D8]/70 mb-3">
            Open your Supabase SQL Editor and execute these files sequentially:
          </p>
          <ol className="space-y-1.5 list-decimal list-inside text-xs font-mono text-[#29101F]/85 dark:text-[#F2C9D8]/90">
            {migrations.map((file) => (
              <li key={file} className="py-1 px-2.5 rounded bg-[#F6F1F3] dark:bg-[#29101F]/60">
                {file}
              </li>
            ))}
          </ol>
        </div>

        <div>
          <h4 className="font-display font-semibold text-sm mb-1.5">3. Configure Auth Redirect URLs</h4>
          <p className="text-xs text-[#29101F]/70 dark:text-[#F2C9D8]/70 leading-relaxed">
            In Supabase <strong>Authentication → URL Configuration</strong>, set <strong>Site URL</strong> to your production origin (not localhost) and add both <code className="font-mono">/auth/callback</code> and <code className="font-mono">/auth/callback*</code> for production and local development (<code className="font-mono">http://localhost:3000/auth/callback*</code>) under <strong>Redirect URLs</strong>.
          </p>
        </div>

        <div className="flex justify-end pt-2 border-t border-[#29101F]/10 dark:border-[#F2C9D8]/12">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Close guide
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
