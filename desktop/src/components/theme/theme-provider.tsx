import { createContext, useContext, useEffect, type ReactNode } from 'react';

type Theme = 'dark';

const ThemeContext = createContext<{ theme: Theme }>({ theme: 'dark' });

export function ThemeProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('light');
    root.classList.add('dark');
  }, []);

  return <ThemeContext.Provider value={{ theme: 'dark' }}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);
