import Image from 'next/image';
import Link from 'next/link';
import { BRAND } from '@luxora/shared-types';
import { Logo } from '@/components/brand/logo';
import { LightWaves } from '@/components/three/light-waves';

export default function AuthLayout({ children }: LayoutProps<'/'>) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden border-r border-line lg:block" aria-hidden>
        <div className="sticky top-0">
          <div className="relative h-dvh">
            <LightWaves />
            <Image src="/hero/auralis-aura-one.webp" alt="" fill priority sizes="55vw" className="object-contain pb-[14%]" />
            <p className="absolute inset-x-12 bottom-12 font-display text-title font-semibold">{BRAND.tagline}</p>
          </div>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-xl flex-col px-[clamp(1.25rem,6vw,5rem)] py-8 lg:mx-0 lg:max-w-none">
        <header><Link href="/" className="inline-block rounded-md"><Logo priority className="h-16" /></Link></header>
        <main id="main" className="flex flex-1 items-center py-10">{children}</main>
      </div>
    </div>
  );
}
