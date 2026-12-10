import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Minikasse · ca. 4 kg ullgris til jul',
  description: 'Ribbe, medisterpølser, nakkekam og kjøttdeig. Ca. 4 kg for 1450 kr, for deg som ikke har plass til en hel kasse i fryseren.',
  openGraph: { images: ['/recipes/minikasse-box.jpg'] },
}

export default function MinikasseLayout({ children }: { children: React.ReactNode }) {
  return children
}
