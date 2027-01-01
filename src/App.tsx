import { Title } from '@solidjs/meta';
import { Loading } from 'solid-js';
// Typed client env, validated and baked in at build time (see env.ts).
import { env } from 'virtual:solid-env/client';
import { version } from '../package.json';
import ThemeToggle from './components/ThemeToggle';
import { paths, Router } from './router';
import './App.css';
import './styles/home.css';
import './styles/room.css';

export default function App() {
  return (
    <Router>
      {(props) => (
        <>
          <Title>{env.VITE_APP_NAME}</Title>
          <a class="skip" href="#main">
            Skip to content
          </a>
          <header class="site-nav">
            <div class="container site-nav__inner">
              <a href={paths()} class="wordmark" aria-label={`${env.VITE_APP_NAME}, home`}>
                {env.VITE_APP_NAME}
              </a>
              <ThemeToggle />
            </div>
          </header>
          <Loading fallback={<main id="main" class="container">Loading...</main>}>
            {props.children}
          </Loading>
          <footer class="site-footer">
            <div class="container">
              <span>
                Made by <a href="https://joaograca.dev/">João Graça</a>
              </span>
              <span>Version {version}</span>
            </div>
          </footer>
        </>
      )}
    </Router>
  );
}
