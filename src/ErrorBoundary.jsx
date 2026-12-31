import React from "react";

export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error("Error de render en Mi Quincena:", error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="crash-screen" role="alert">
        <div className="crash-card">
          <span className="brand-mark">!</span>
          <h1>Algo salió mal al mostrar la app</h1>
          <p>Tus datos guardados en este dispositivo no se borraron. Recarga para intentarlo de nuevo; si el problema sigue, revisa el respaldo local antes de continuar.</p>
          <pre>{String(this.state.error?.message || this.state.error).slice(0, 300)}</pre>
          <button type="button" className="button button-primary" onClick={() => window.location.reload()}>Recargar la aplicación</button>
        </div>
      </main>
    );
  }
}
