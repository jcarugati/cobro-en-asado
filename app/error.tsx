"use client";

import { UnitIcon } from "../src/components/UnitIcon.tsx";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="plain">
      <h1 className="brand"><UnitIcon unit="asado" />Cobro en Asado</h1>
      <section className="card">
        <p className="message">No se pudieron cargar los precios.</p>
        <p>Probá de nuevo en un rato.</p>
        <div className="share-actions">
          <button type="button" className="cta" onClick={() => retry()}>Reintentar</button>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- next/link in a root boundary loads on every route (3.3 KB gzip); a full load is fine from here. */}
          <a className="cta cta-quiet" href="/">Ir al inicio</a>
        </div>
      </section>
    </main>
  );
}
