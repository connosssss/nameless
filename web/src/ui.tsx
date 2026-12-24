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

export function Select({ label, ...props }: ComponentProps<'select'> & { label: string }) {
  return (
    <label className="grid gap-1">
      {label}
      <select
        className="w-full rounded-md border border-line bg-page px-3 py-2.5 text-heading"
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
