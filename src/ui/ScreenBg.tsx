export function ScreenBg({ variant }: { variant: 'table' | 'dim' }) {
  return (
    <>
      <div className={`screen-bg ${variant}`} data-variant={variant} />
      {variant === 'dim' && <div className="screen-bg-overlay" />}
    </>
  )
}
