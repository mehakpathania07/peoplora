import { ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';
import { LEGAL_LAST_UPDATED, TERMS_VERSION } from '../lib/legal.ts';
import { IOS_EASE } from '../lib/motion.ts';

interface TermsPageProps {
  onBack: () => void;
  onOpenAbout: () => void;
  onOpenPrivacy: () => void;
}

const SECTIONS = [
  {
    title: '1. Introduction',
    body: 'These Terms & Conditions govern your access to and use of PEOPLORA ("the Platform"), a multi-tenant human resource management workspace designed for growing organizations. By accessing the Platform, you agree to these terms and acknowledge our Privacy Policy.',
  },
  {
    title: '2. Account Registration',
    body: 'Users must provide accurate, complete, and current details when creating an account or registering a company workspace. Each account belongs to a single individual and should not be shared with others.',
  },
  {
    title: '3. Authorized Use',
    body: 'Only authorized representatives may register a company workspace and invite team members. Access to modules and records is governed by assigned roles—Company Owner, HR/Admin, and Employee—and users may only view or modify data permitted for their role.',
  },
  {
    title: '4. Company and Employee Responsibilities',
    body: 'Company Owners are responsible for configuring workspace settings, assigning HR/Admin roles carefully, and ensuring their organization meets applicable employment and data obligations. Employees are responsible for recording accurate attendance, submitting truthful leave requests, and keeping personal contact information up to date.',
  },
  {
    title: '5. Account Security',
    body: 'You are responsible for keeping your password confidential and signing out on shared or public devices. If you suspect unauthorized access to your account, reset your password immediately and notify your Company Owner or HR/Admin.',
  },
  {
    title: '6. Acceptable Use',
    body: 'You must not attempt to access another company’s workspace, bypass authentication or security controls, upload malicious content, interfere with platform stability, or use PEOPLORA for unlawful or abusive activity.',
  },
  {
    title: '7. Data Accuracy',
    body: 'PEOPLORA stores and presents HR records entered by your organization and its members. Attendance entries, leave balances, recruitment details, and salary records should be reviewed by authorized personnel before decisions are made. The Platform does not provide legal, accounting, or statutory tax advice.',
  },
  {
    title: '8. Service Availability',
    body: 'We strive to keep PEOPLORA dependable and responsive, though uninterrupted availability cannot be guaranteed. Temporary pauses may occur for maintenance, updates, or external infrastructure disruptions beyond our reasonable control.',
  },
  {
    title: '9. Suspension and Termination',
    body: 'Access may be suspended or terminated if these terms are seriously breached, a security risk is identified, or action is required by applicable law. Company Owners control employee account status within their workspace and may deactivate accounts when employment ends.',
  },
  {
    title: '10. Limitation of Liability',
    body: 'To the extent permitted by applicable law, PEOPLORA is provided on an "as is" and "as available" basis. We are not responsible for indirect or consequential losses, payroll disputes, or compliance penalties resulting from data entered or decisions taken by your organization.',
  },
  {
    title: '11. Changes to Terms',
    body: 'These Terms & Conditions may be updated as PEOPLORA evolves. Revisions will display a new version number and updated date at the top of this page. Continued use after updated terms are posted indicates acceptance of the changes.',
  },
];

export function TermsPage({ onBack, onOpenAbout, onOpenPrivacy }: TermsPageProps) {
  return (
    <div className="min-h-screen peoplora-canvas flex flex-col">
      <header className="sticky top-0 z-30 h-16 px-5 sm:px-8 lg:px-10 pr-14 sm:pr-20 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12 bg-white/80 dark:bg-[#100B13]/85 backdrop-blur-xl flex items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#29101F]/75 dark:text-[#F2C9D8]/80 hover:text-[#100B13] dark:hover:text-white active:scale-[0.97] transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </button>
          <span className="font-display text-base font-extrabold tracking-tight text-[#100B13] dark:text-white whitespace-nowrap">
            PEOPLORA
          </span>
        </div>
        <nav className="flex items-center gap-4 text-xs font-medium shrink-0">
          <button
            type="button"
            onClick={onOpenAbout}
            className="text-[#29101F]/70 dark:text-[#F2C9D8]/75 hover:text-[#007BA7] dark:hover:text-[#5cc2e6] transition-colors cursor-pointer whitespace-nowrap"
          >
            About
          </button>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer whitespace-nowrap"
          >
            Privacy Policy
          </button>
        </nav>
      </header>

      <main className="flex-1 max-w-3xl mx-auto w-full px-5 sm:px-8 py-12">
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.38, ease: IOS_EASE }}
          className="mb-8 pb-6 border-b border-[#29101F]/10 dark:border-[#F2C9D8]/12"
        >
          <p className="text-xs font-mono text-[#007BA7] dark:text-[#5cc2e6]">
            Version {TERMS_VERSION} · Last updated {LEGAL_LAST_UPDATED}
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#100B13] dark:text-white mt-2">
            Terms &amp; Conditions
          </h1>
          <p className="text-sm text-[#29101F]/70 dark:text-[#F2C9D8]/70 mt-2">
            Clear guidelines for creating an account, managing a company workspace, and using PEOPLORA responsibly.
          </p>
        </motion.div>

        <motion.article
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: 0.06, ease: IOS_EASE }}
          className="glass-panel rounded-2xl p-6 sm:p-9 space-y-6"
        >
          {SECTIONS.map((section) => (
            <section key={section.title} className="space-y-1.5">
              <h2 className="font-display text-base font-semibold text-[#100B13] dark:text-white">
                {section.title}
              </h2>
              <p className="text-sm text-[#29101F]/80 dark:text-[#F2C9D8]/80 leading-relaxed">
                {section.body}
              </p>
            </section>
          ))}
        </motion.article>
      </main>
    </div>
  );
}
