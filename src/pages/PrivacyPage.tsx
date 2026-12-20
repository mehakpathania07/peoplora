import { ArrowLeft } from 'lucide-react';
import { motion } from 'framer-motion';
import { LEGAL_LAST_UPDATED, PRIVACY_VERSION } from '../lib/legal.ts';
import { IOS_EASE } from '../lib/motion.ts';

interface PrivacyPageProps {
  onBack: () => void;
  onOpenAbout: () => void;
  onOpenTerms: () => void;
}

const SECTIONS = [
  {
    title: '1. Information Collected',
    body: 'PEOPLORA collects only the information needed to run the HR features your organization chooses to use. This includes account authentication details, explicit policy acceptance records, company workspace configuration, and HR records entered by authorized users.',
  },
  {
    title: '2. Company and Employee Information',
    body: 'Company workspaces may store company name, email, industry, size, country, timezone, departments, designations, locations, shifts, and holiday calendars. Employee profiles may include employee ID, full name, work email, phone number, joining date, employment type, reporting manager, address, emergency contact, attendance logs, leave requests, recruitment details, and salary records.',
  },
  {
    title: '3. How Information Is Used',
    body: 'Information is used solely to authenticate users, isolate company workspaces, operate core HR workflows (employees, attendance, leave, recruitment, and salary slips), show relevant workspace notifications, and maintain administrative audit history.',
  },
  {
    title: '4. Authentication and Security',
    body: 'Account sign-in and password management are handled through Supabase Authentication. We apply practical technical safeguards such as encrypted transport (HTTPS in production), input validation, role-based API authorization, and keeping privileged server keys strictly separate from browser code.',
  },
  {
    title: '5. Data Storage',
    body: 'Workspace data is stored in a PostgreSQL database hosted on Supabase. Each company’s records are logically separated by company identifier and enforced with PostgreSQL Row Level Security (RLS) policies.',
  },
  {
    title: '6. Access and Permissions',
    body: 'Access inside a company workspace is restricted by assigned role: Company Owners manage overall settings and roles, HR/Admin users manage authorized HR records, and Employees can view only permitted company information and their own attendance, leave, and salary slip records. Users cannot access other companies’ records.',
  },
  {
    title: '7. Data Retention',
    body: 'Records are kept for as long as the company workspace remains active or as needed for operational and record-keeping purposes determined by the employer. Consent logs are retained to document acceptance of policy versions.',
  },
  {
    title: '8. Data Deletion Requests',
    body: 'Employees wishing to correct or delete employer-managed HR records should submit their request to their Company Owner or HR/Admin, who manages workspace records. Company Owners can deactivate employee records or request full workspace removal.',
  },
  {
    title: '9. User Privacy Rights',
    body: 'Depending on applicable laws in your jurisdiction, individuals may request access to their personal information, correction of inaccurate details, or removal of data where legally permitted. PEOPLORA does not sell personal information and does not claim external legal certification or third-party compliance audits.',
  },
  {
    title: '10. Policy Updates',
    body: 'We may revise this Privacy Policy as features evolve. Updates will display a revised version identifier and last-updated date at the top of this page so changes are clear and easy to review.',
  },
];

export function PrivacyPage({ onBack, onOpenAbout, onOpenTerms }: PrivacyPageProps) {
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
            onClick={onOpenTerms}
            className="text-[#007BA7] dark:text-[#5cc2e6] hover:underline cursor-pointer whitespace-nowrap"
          >
            Terms &amp; Conditions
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
            Version {PRIVACY_VERSION} · Last updated {LEGAL_LAST_UPDATED}
          </p>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#100B13] dark:text-white mt-2">
            Privacy Policy
          </h1>
          <p className="text-sm text-[#29101F]/70 dark:text-[#F2C9D8]/70 mt-2">
            Transparent details on how PEOPLORA collects, protects, and manages company and employee information.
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
