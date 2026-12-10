import Image from "next/image";
import Link from "next/link";

export function BrandLink() {
  return (
    <Link href="/" className="inline-flex items-center gap-2 text-xl font-semibold tracking-tight">
      <Image src="/brand/blindstats-logo.svg" width={40} height={40} alt="" unoptimized />
      <span>blindstats</span>
    </Link>
  );
}
