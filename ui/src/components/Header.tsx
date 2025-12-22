import { ConnectButton } from '@rainbow-me/rainbowkit';
import '../styles/Header.css';

export function Header() {
  return (
    <header className="header">
      <div className="header-container">
        <div className="header-content">
          <div className="header-left">
            <div className="brand-pill">HiddenVote</div>
            <div>
              <h1 className="header-title">Encrypted elections, public trust.</h1>
              <p className="header-subtitle">
                Build secure polls where choices stay private until the community reveals the verified outcome.
              </p>
            </div>
          </div>
          <ConnectButton />
        </div>
      </div>
    </header>
  );
}
