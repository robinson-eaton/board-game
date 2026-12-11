import './globals.css';

export const metadata = {
  title: 'Board — Game Night Slate & 7/5/3 League',
  description: 'Pre-7:00 PM group slate voting, Google Sheet shelf sync, and 7/5/3 season standings.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F5F0] text-[#1C1B18] antialiased">
        {children}
      </body>
    </html>
  );
}
