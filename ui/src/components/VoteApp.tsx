import { useMemo, useState } from 'react';
import { Contract } from 'ethers';
import { useAccount, useReadContract } from 'wagmi';
import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';
import { useEthersSigner } from '../hooks/useEthersSigner';
import { useZamaInstance } from '../hooks/useZamaInstance';
import { Header } from './Header';
import { PollCard } from './PollCard';
import '../styles/VoteApp.css';

const MIN_OPTIONS = 2;
const MAX_OPTIONS = 8;

export function VoteApp() {
  const { address } = useAccount();
  const signerPromise = useEthersSigner();
  const { instance, isLoading: zamaLoading, error: zamaError } = useZamaInstance();

  const { data: pollCount, refetch: refetchPollCount } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'pollCount',
  });

  const pollCountNumber = pollCount ? Number(pollCount) : 0;
  const pollIds = useMemo(
    () => Array.from({ length: pollCountNumber }, (_, index) => pollCountNumber - 1 - index),
    [pollCountNumber],
  );

  const [pollName, setPollName] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [endTime, setEndTime] = useState('');
  const [createError, setCreateError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [createSuccess, setCreateSuccess] = useState('');

  const updateOption = (index: number, value: string) => {
    setPollOptions((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const addOption = () => {
    setPollOptions((prev) => (prev.length < MAX_OPTIONS ? [...prev, ''] : prev));
  };

  const removeOption = (index: number) => {
    setPollOptions((prev) => prev.filter((_, idx) => idx !== index));
  };

  const resetForm = () => {
    setPollName('');
    setPollOptions(['', '']);
    setEndTime('');
  };

  const handleCreatePoll = async (event: React.FormEvent) => {
    event.preventDefault();
    setCreateError('');
    setCreateSuccess('');

    if (!address || !signerPromise) {
      setCreateError('Connect your wallet before creating a poll.');
      return;
    }

    const name = pollName.trim();
    const options = pollOptions.map((option) => option.trim()).filter((option) => option.length > 0);
    const endTimestamp = Math.floor(new Date(endTime).getTime() / 1000);

    if (!name) {
      setCreateError('Poll name is required.');
      return;
    }
    if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
      setCreateError(`Provide between ${MIN_OPTIONS} and ${MAX_OPTIONS} options.`);
      return;
    }
    if (Number.isNaN(endTimestamp) || endTimestamp <= Math.floor(Date.now() / 1000)) {
      setCreateError('Pick an end time in the future.');
      return;
    }

    setIsCreating(true);
    try {
      const signer = await signerPromise;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.createPoll(name, options, endTimestamp);
      await tx.wait();
      await refetchPollCount();
      setCreateSuccess('Poll created and ready for encrypted votes.');
      resetForm();
    } catch (error) {
      console.error('Create poll failed:', error);
      setCreateError('Failed to create poll. Please try again.');
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <div className="vote-app">
      <Header />
      <main className="vote-main">
        <section className="hero-panel reveal">
          <div>
            <p className="eyebrow">Confidential voting on Sepolia</p>
            <h2 className="hero-title">Hidden ballots, verifiable outcomes.</h2>
            <p className="hero-subtitle">
              Every choice is encrypted with Zama FHE. Results stay private until the poll ends, then anyone can
              decrypt and publish them on-chain with proof verification.
            </p>
          </div>
          <div className="hero-metrics">
            <div className="metric-card">
              <p className="metric-label">Live polls</p>
              <p className="metric-value">{pollCountNumber}</p>
            </div>
            <div className="metric-card">
              <p className="metric-label">Encryption status</p>
              <p className="metric-value">
                {zamaLoading ? 'Connecting' : zamaError ? 'Offline' : 'Ready'}
              </p>
            </div>
          </div>
        </section>

        <section className="create-panel reveal" style={{ animationDelay: '0.1s' }}>
          <div className="section-header">
            <h3>Create a new poll</h3>
            <p>Set the title, candidates, and close time. Choices are encrypted on submit.</p>
          </div>
          <form className="create-form" onSubmit={handleCreatePoll}>
            <div className="field-group">
              <label className="field-label">Poll name</label>
              <input
                type="text"
                value={pollName}
                onChange={(event) => setPollName(event.target.value)}
                placeholder="e.g. 2024 Board Election"
                className="text-input"
              />
            </div>
            <div className="field-group">
              <div className="field-row">
                <label className="field-label">Candidates</label>
                <span className="field-hint">{pollOptions.length} / {MAX_OPTIONS}</span>
              </div>
              <div className="option-grid">
                {pollOptions.map((option, index) => (
                  <div className="option-input" key={`option-${index}`}>
                    <input
                      type="text"
                      value={option}
                      onChange={(event) => updateOption(index, event.target.value)}
                      placeholder={`Option ${index + 1}`}
                      className="text-input"
                    />
                    {pollOptions.length > MIN_OPTIONS && (
                      <button
                        type="button"
                        className="ghost-button"
                        onClick={() => removeOption(index)}
                        aria-label="Remove option"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="option-actions">
                <button
                  type="button"
                  className="ghost-button"
                  onClick={addOption}
                  disabled={pollOptions.length >= MAX_OPTIONS}
                >
                  Add option
                </button>
              </div>
            </div>
            <div className="field-group">
              <label className="field-label">End time</label>
              <input
                type="datetime-local"
                value={endTime}
                onChange={(event) => setEndTime(event.target.value)}
                className="text-input"
              />
            </div>
            {createError && <p className="form-error">{createError}</p>}
            {createSuccess && <p className="form-success">{createSuccess}</p>}
            <button type="submit" className="primary-button" disabled={isCreating}>
              {isCreating ? 'Creating poll...' : 'Create poll'}
            </button>
          </form>
        </section>

        <section className="polls-panel reveal" style={{ animationDelay: '0.2s' }}>
          <div className="section-header">
            <h3>Open polls</h3>
            <p>Vote with encrypted choices, finalize after the deadline, then decrypt and publish results.</p>
          </div>
          {pollIds.length === 0 ? (
            <div className="empty-state">
              <p>No polls yet. Create the first one to get started.</p>
            </div>
          ) : (
            <div className="poll-grid">
              {pollIds.map((pollId, index) => (
                <PollCard
                  key={`poll-${pollId}`}
                  pollId={pollId}
                  index={index}
                  address={address}
                  instance={instance}
                  signerPromise={signerPromise}
                />
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
