import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Green Leaf Dental",
  description: "Dental lead and appointment operations",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
