import type { ComponentProps, ReactNode } from 'react'

export function Card({ wide = false, children }: { wide?: boolean; children: ReactNode }) {
  return (
    <main className={`mx-auto mt-[10vh] grid gap-4 px-4 pb-8 ${wide ? 'max-w-2xl' : 'max-w-sm'}`}>
      {children}
    </main>
  )
}

export function Title({ children, ...props }: ComponentProps<'h1'>) {
  return <h1 className="text-3xl font-medium tracking-tight text-heading" {...props}>{children}</h1>
}

const buttonStyles = {
  primary: 'border border-heading bg-heading text-page hover:opacity-90',
  secondary: 'border border-line text-heading hover:border-body',
  link: 'underline hover:text-heading',
}

type ButtonProps = ComponentProps<'button'> & { variant?: keyof typeof buttonStyles }

export function Button({ variant = 'primary', ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={`w-full cursor-pointer rounded-md px-3 py-2.5 disabled:cursor-default  ${buttonStyles[variant]}`}
      {...props}
    />
  )
}

export function Field({ label, ...props }: ComponentProps<'input'> & { label: string }) {
  return (
    <label className="grid gap-1">
      {label}
      <input
        className="w-full rounded-md border border-line px-3 py-2.5 text-heading"
        {...props}
      />
    </label>
  )
}

export function ErrorMessage({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-danger">
      {children}
    </p>
  )
}

export function TextLink(props: ComponentProps<'a'>) {
  return <a className="justify-self-start underline hover:text-heading" {...props} />
}

const icons = {
  add: 'M12 5v14M5 12h14',
  back: 'M15 6l-6 6 6 6',
  chats: 'M20 15a2 2 0 0 1-2 2H9l-5 4V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2z',
  close: 'M6 6l12 12M18 6L6 18',
  delete: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  files: 'M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  folder: 'M9 6l6 6-6 6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  newFolder:
    'M3 6a1 1 0 0 1 1-1h5l2 3h9a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM12 10.5v6M9 13.5h6',
  send: 'M12 19V5M6 11l6-6 6 6',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.18V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 7.18 19.73l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 3.09 14H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.18-2.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 2.82 1.18l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 20.91 10H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
}

export function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="size-4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 2.5 : 1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[name]} />
    </svg>
  )
}

type IconProps = { icon: keyof typeof icons; label: string; size?: keyof typeof iconSizes }

const iconSizes = { normal: 'size-9', small: 'size-7' }
const iconStyle =
  'grid shrink-0 cursor-pointer place-items-center rounded-md hover:bg-heading/5 hover:text-heading aria-[current=page]:bg-heading/8 aria-[current=page]:text-heading aria-expanded:text-heading disabled:cursor-default'

export function IconButton({ icon, label, size = 'normal', ...props }: ComponentProps<'button'> & IconProps) {
  return (
    <button type="button" className={`${iconStyle} ${iconSizes[size]}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} />
    </button>
  )
}

export function IconLink({ icon, label, size = 'normal', ...props }: ComponentProps<'a'> & IconProps) {
  return (
    <a className={`${iconStyle} ${iconSizes[size]}`} aria-label={label} title={label} {...props}>
      <Icon name={icon} />
    </a>
  )
}

export function PaneHeader({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex h-10 items-center justify-between pl-2">
      <h2 className="font-medium text-heading">{title}</h2>
      {children}
    </div>
  )
}
