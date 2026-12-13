import { SPRITE } from '@/lib/shell';

/** The Thirdbots mark and wordmark. Includes the SVG symbols it draws from. */
export function Logo() {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: SPRITE }} />
      <span className="logo">
        <svg className="mark" viewBox="0 0 3803 1527" aria-hidden="true">
          <use href="#tb-m" x="-492" y="-499" width="4792" height="2560" />
        </svg>
        Thirdbots
      </span>
    </>
  );
}
