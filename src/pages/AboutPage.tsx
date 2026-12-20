import {
  ArrowLeft,
  BarChart3,
  Briefcase,
  CalendarDays,
  Clock,
  Compass,
  ReceiptIndianRupee,
  Target,
  Users,
} from 'lucide-react';
import { motion } from 'framer-motion';
import { IOS_EASE } from '../lib/motion.ts';

interface AboutPageProps {
  onBack: () => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
}

const OFFERINGS = [
  {
    icon: Users,
    title: 'Employee Management',
    description: 'Centralized employee profiles, departments, designations, shifts, and role-based access in one organized directory.',
  },
  {
    icon: Clock,
    title: 'Attendance Management',
    description: 'Straightforward daily check-ins, check-outs, work duration tracking, and monthly attendance overviews.',
  },
  {
    icon: CalendarDays,
    title: 'Leave Management',
    description: 'Clear leave balances, fast employee applications, single-level manager approvals, and company holiday calendars.',
  },
  {
    icon: Briefcase,
    title: 'Recruitment',
    description: 'Structured job openings and candidate tracking so hiring stays transparent from application to offer.',
  },
  {
    icon: ReceiptIndianRupee,
    title: 'Salary Management',
    description: 'Clean manual salary records with downloadable PDF salary slips kept private for each employee.',
  },
  {
    icon: BarChart3,
    title: 'HR Insights and Reports',
    description: 'Real-time workspace summaries covering headcount distribution, attendance presence, open roles, and payroll totals.',
  },
];

export function AboutPage({ onBack, onOpenTerms, onOpenPrivacy }: AboutPageProps) {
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
            onClick={onOpenTerms}
            className="text-[#29101F]/70 dark:text-[#F2C9D8]/75 hover:text-[#007BA7] dark:hover:text-[#5cc2e6] transition-colors cursor-pointer whitespace-nowrap"
          >
            Terms
          </button>
          <button
            type="button"
            onClick={onOpenPrivacy}
            className="text-[#29101F]/70 dark:text-[#F2C9D8]/75 hover:text-[#007BA7] dark:hover:text-[#5cc2e6] transition-colors cursor-pointer whitespace-nowrap"
          >
            Privacy
          </button>
        </nav>
      </header>

      <main className="flex-1 max-w-5xl mx-auto w-full px-5 sm:px-8 py-12 sm:py-16 space-y-12">
        {/* Hero Intro */}
        <motion.section
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: IOS_EASE }}
          className="glass-panel rounded-3xl p-7 sm:p-11 relative overflow-hidden"
        >
          <div
            aria-hidden="true"
            className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-[#FF2D95]/10 dark:bg-[#FF2D95]/15 blur-3xl pointer-events-none"
          />
          <div
            aria-hidden="true"
            className="absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-[#007BA7]/10 dark:bg-[#007BA7]/18 blur-3xl pointer-events-none"
          />

          <div className="relative z-10 max-w-2xl space-y-4">
            <p className="text-xs font-semibold tracking-wide text-[#FF2D95]">
              People. Purpose. Progress.
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#100B13] dark:text-white leading-tight">
              About PEOPLORA
            </h1>
            <p className="text-base sm:text-lg text-[#29101F]/85 dark:text-[#F6F1F3]/85 leading-relaxed">
              PEOPLORA is designed to make people management simpler, more organized and more meaningful for growing organizations.
            </p>
            <p className="text-sm sm:text-[15px] text-[#29101F]/70 dark:text-[#F2C9D8]/75 leading-relaxed">
              Our purpose is to bring essential HR operations into one connected workspace so businesses can spend less time managing complexity and more time supporting their people.
            </p>
          </div>
        </motion.section>

        {/* Vision & Mission */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.42, ease: IOS_EASE }}
            className="glass-panel rounded-2xl p-7 space-y-3"
          >
            <div className="h-10 w-10 rounded-xl bg-[#FF2D95]/12 text-[#FF2D95] flex items-center justify-center">
              <Compass className="h-5 w-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
              Our Vision
            </h2>
            <p className="text-sm sm:text-[15px] text-[#29101F]/80 dark:text-[#F2C9D8]/80 leading-relaxed">
              To make modern, people-first HR management accessible to organizations of every size.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.42, delay: 0.08, ease: IOS_EASE }}
            className="glass-panel rounded-2xl p-7 space-y-3"
          >
            <div className="h-10 w-10 rounded-xl bg-[#007BA7]/14 text-[#007BA7] dark:text-[#5cc2e6] flex items-center justify-center">
              <Target className="h-5 w-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#100B13] dark:text-white">
              Our Mission
            </h2>
            <p className="text-sm sm:text-[15px] text-[#29101F]/80 dark:text-[#F2C9D8]/80 leading-relaxed">
              To simplify everyday HR processes through thoughtful design, connected information and reliable technology.
            </p>
          </motion.div>
        </section>

        {/* What PEOPLORA Offers */}
        <section className="space-y-6">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.4, ease: IOS_EASE }}
          >
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#100B13] dark:text-white">
              What PEOPLORA Offers
            </h2>
            <p className="text-sm text-[#29101F]/65 dark:text-[#F2C9D8]/65 mt-1.5">
              Six connected essentials built for calm, dependable everyday HR operations.
            </p>
          </motion.div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {OFFERINGS.map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.title}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.15 }}
                  transition={{ duration: 0.38, delay: idx * 0.05, ease: IOS_EASE }}
                  className="glass-panel rounded-2xl p-6 space-y-3 hover:shadow-md transition-shadow duration-300"
                >
                  <div className="h-9 w-9 rounded-xl bg-[#F2C9D8]/45 dark:bg-[#29101F] text-[#29101F] dark:text-[#F2C9D8] flex items-center justify-center">
                    <Icon className="h-4 w-4" />
                  </div>
                  <h3 className="font-display text-base font-semibold text-[#100B13] dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#29101F]/70 dark:text-[#F2C9D8]/70 leading-relaxed">
                    {item.description}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="px-5 sm:px-8 lg:px-10 py-5 border-t border-[#29101F]/8 dark:border-[#F2C9D8]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-[#29101F]/55 dark:text-[#F2C9D8]/55">
        <span>© {new Date().getFullYear()} PEOPLORA · People. Purpose. Progress.</span>
        <div className="flex items-center gap-4">
          <button type="button" onClick={onOpenTerms} className="hover:text-[#100B13] dark:hover:text-white hover:underline cursor-pointer">
            Terms &amp; Conditions
          </button>
          <button type="button" onClick={onOpenPrivacy} className="hover:text-[#100B13] dark:hover:text-white hover:underline cursor-pointer">
            Privacy Policy
          </button>
        </div>
      </footer>
    </div>
  );
}
