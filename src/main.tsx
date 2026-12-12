import { render } from 'preact';
import { App } from './app';
import { chargerCiqual } from './data/depot';
import './ui/style.css';

chargerCiqual();
render(<App />, document.getElementById('app')!);
