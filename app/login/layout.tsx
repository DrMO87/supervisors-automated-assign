import Image from 'next/image';

/**
 * Session Master series sign-in frame — the same as Final Exam Maker and
 * Control Management Studio: navy gradient, logo lockup with the product name
 * in gold, and a white card underneath.
 */
export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center gap-6 px-4 py-10 bg-gradient-to-b from-[#0a1f44] via-[#07193a] to-[#04112a]">
      <div className="flex flex-col items-center gap-3">
        <Image
          src="/images/logo-sm-dark.png"
          alt="Session Master"
          width={232}
          height={126}
          priority
          className="w-[210px] h-auto"
        />
        <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-gold-400">
          Supervisors Automated Assign
        </p>
      </div>
      {children}
    </div>
  );
}
