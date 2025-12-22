import { useMemo, useState } from 'react';
import { Contract } from 'ethers';
import { useReadContract } from 'wagmi';
import type { Address } from 'viem';
import { CONTRACT_ABI, CONTRACT_ADDRESS } from '../config/contracts';

type DecryptionPayload = {
  cleartexts: `0x${string}`;
  proof: `0x${string}`;
};

type PollCardProps = {
  pollId: number;
  index: number;
  address?: Address;
  instance: any;
  signerPromise?: Promise<any>;
};

const formatTimestamp = (timestamp: number) => {
  if (!timestamp) {
    return 'Unknown';
  }
  return new Date(timestamp * 1000).toLocaleString();
};

const formatCountdown = (timestamp: number) => {
  const diff = timestamp - Math.floor(Date.now() / 1000);
  if (diff <= 0) {
    return 'Ended';
  }
  const hours = Math.floor(diff / 3600);
  const minutes = Math.floor((diff % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m left`;
  }
  return `${minutes}m left`;
};

export function PollCard({ pollId, index, address, instance, signerPromise }: PollCardProps) {
  const pollIdValue = BigInt(pollId);

  const { data: pollData, refetch: refetchPoll, isLoading: pollLoading } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getPoll',
    args: [pollIdValue],
  });

  const { data: options, refetch: refetchOptions } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getPollOptions',
    args: [pollIdValue],
  });

  const { data: hasVoted, refetch: refetchHasVoted } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'hasVoted',
    args: address ? [pollIdValue, address] : undefined,
    query: {
      enabled: !!address,
    },
  });

  const { data: isEnded, refetch: refetchIsEnded } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'isPollEnded',
    args: [pollIdValue],
  });

  const { data: publishedResults, refetch: refetchPublishedResults } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getPublishedResults',
    args: [pollIdValue],
  });

  const { refetch: refetchEncryptedCounts } = useReadContract({
    address: CONTRACT_ADDRESS,
    abi: CONTRACT_ABI,
    functionName: 'getEncryptedCounts',
    args: [pollIdValue],
    query: {
      enabled: false,
    },
  });

  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [isVoting, setIsVoting] = useState(false);
  const [voteError, setVoteError] = useState('');
  const [voteSuccess, setVoteSuccess] = useState('');

  const [isFinalizing, setIsFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState('');

  const [isDecrypting, setIsDecrypting] = useState(false);
  const [decryptionError, setDecryptionError] = useState('');
  const [decryptedResults, setDecryptedResults] = useState<number[] | null>(null);
  const [decryptionPayload, setDecryptionPayload] = useState<DecryptionPayload | null>(null);

  const [isPublishing, setIsPublishing] = useState(false);
  const [publishError, setPublishError] = useState('');
  const [publishSuccess, setPublishSuccess] = useState('');

  const pollName = pollData ? pollData[0] : '';
  const endTime = pollData ? Number(pollData[1]) : 0;
  const creator = pollData ? (pollData[2] as string) : '';
  const finalized = pollData ? (pollData[3] as boolean) : false;
  const resultsPublished = pollData ? (pollData[4] as boolean) : false;
  const optionCount = pollData ? Number(pollData[5]) : 0;

  const readableOptions = options ?? [];

  const published = useMemo(() => {
    if (!publishedResults) {
      return [];
    }
    return publishedResults.map((value) => Number(value));
  }, [publishedResults]);

  const endedStatus = typeof isEnded === 'boolean'
    ? isEnded
    : endTime > 0 && endTime <= Math.floor(Date.now() / 1000);

  const statusLabel = useMemo(() => {
    if (resultsPublished) {
      return 'Published';
    }
    if (finalized) {
      return 'Finalized';
    }
    if (endedStatus) {
      return 'Ended';
    }
    return 'Active';
  }, [endedStatus, finalized, resultsPublished]);

  const refreshAll = async () => {
    await Promise.all([refetchPoll(), refetchOptions(), refetchHasVoted(), refetchIsEnded(), refetchPublishedResults()]);
  };

  const handleVote = async () => {
    setVoteError('');
    setVoteSuccess('');
    if (selectedOption === null) {
      setVoteError('Select an option before voting.');
      return;
    }
    if (!address || !signerPromise) {
      setVoteError('Connect your wallet to vote.');
      return;
    }
    if (!instance) {
      setVoteError('Encryption service is still loading.');
      return;
    }

    setIsVoting(true);
    try {
      const encryptedInput = instance.createEncryptedInput(CONTRACT_ADDRESS, address);
      encryptedInput.add8(selectedOption);
      const encryptedChoice = await encryptedInput.encrypt();

      const signer = await signerPromise;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.vote(pollId, encryptedChoice.handles[0], encryptedChoice.inputProof);
      await tx.wait();
      setVoteSuccess('Vote submitted with encrypted choice.');
      await refreshAll();
    } catch (error) {
      console.error('Vote failed:', error);
      setVoteError('Vote failed. Please try again.');
    } finally {
      setIsVoting(false);
    }
  };

  const handleFinalize = async () => {
    setFinalizeError('');
    if (!signerPromise) {
      setFinalizeError('Connect your wallet to finalize.');
      return;
    }

    setIsFinalizing(true);
    try {
      const signer = await signerPromise;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.finalizePoll(pollId);
      await tx.wait();
      await refreshAll();
    } catch (error) {
      console.error('Finalize failed:', error);
      setFinalizeError('Failed to finalize. Please try again.');
    } finally {
      setIsFinalizing(false);
    }
  };

  const handleDecrypt = async () => {
    setDecryptionError('');
    setPublishSuccess('');
    if (!instance) {
      setDecryptionError('Encryption service is still loading.');
      return;
    }

    setIsDecrypting(true);
    try {
      const countsResult = await refetchEncryptedCounts();
      const handles = (countsResult.data ?? []) as string[];
      if (handles.length === 0) {
        throw new Error('Missing encrypted counts.');
      }

      const decrypted = await instance.publicDecrypt(handles);
      const clearValues = decrypted.clearValues ?? {};
      const clearCounts = handles.map((handle) => Number(clearValues[handle] ?? 0n));

      setDecryptedResults(clearCounts);
      setDecryptionPayload({
        cleartexts: decrypted.abiEncodedClearValues,
        proof: decrypted.decryptionProof,
      });
    } catch (error) {
      console.error('Decryption failed:', error);
      setDecryptionError('Public decryption failed. Try again in a moment.');
    } finally {
      setIsDecrypting(false);
    }
  };

  const handlePublish = async () => {
    setPublishError('');
    setPublishSuccess('');
    if (!decryptionPayload) {
      setPublishError('Decrypt results before publishing.');
      return;
    }
    if (!signerPromise) {
      setPublishError('Connect your wallet to publish.');
      return;
    }

    setIsPublishing(true);
    try {
      const signer = await signerPromise;
      const contract = new Contract(CONTRACT_ADDRESS, CONTRACT_ABI, signer);
      const tx = await contract.publishResults(pollId, decryptionPayload.cleartexts, decryptionPayload.proof);
      await tx.wait();
      setPublishSuccess('Results published on-chain.');
      await refreshAll();
    } catch (error) {
      console.error('Publish failed:', error);
      setPublishError('Publishing failed. Make sure the proof is valid.');
    } finally {
      setIsPublishing(false);
    }
  };

  return (
    <article className="poll-card reveal" style={{ animationDelay: `${0.1 + index * 0.05}s` }}>
      {pollLoading ? (
        <div className="poll-loading">Loading poll...</div>
      ) : (
        <>
          <div className="poll-header">
            <div>
              <p className="poll-id">Poll #{pollId}</p>
              <h4>{pollName}</h4>
            </div>
            <span className={`status-badge status-${statusLabel.toLowerCase()}`}>{statusLabel}</span>
          </div>

          <div className="poll-meta">
            <div>
              <span className="meta-label">Ends</span>
              <span className="meta-value">{formatTimestamp(endTime)}</span>
            </div>
            <div>
              <span className="meta-label">Time</span>
              <span className="meta-value">{formatCountdown(endTime)}</span>
            </div>
            <div>
              <span className="meta-label">Creator</span>
              <span className="meta-value">{creator ? `${creator.slice(0, 6)}...${creator.slice(-4)}` : '-'}</span>
            </div>
          </div>

          <div className="poll-body">
            <div className="poll-options">
              {readableOptions.map((option: string, optionIndex: number) => (
                <label
                  key={`${pollId}-${optionIndex}`}
                  className={`option-row ${selectedOption === optionIndex ? 'selected' : ''}`}
                >
                  <input
                    type="radio"
                    name={`poll-${pollId}`}
                    value={optionIndex}
                    checked={selectedOption === optionIndex}
                    onChange={() => setSelectedOption(optionIndex)}
                    disabled={!!hasVoted || endedStatus}
                  />
                  <span>{option}</span>
                </label>
              ))}
            </div>

            <div className="poll-actions">
              <button
                type="button"
                className="primary-button"
                onClick={handleVote}
                disabled={!!hasVoted || endedStatus || isVoting || optionCount === 0}
              >
                {hasVoted ? 'Vote submitted' : isVoting ? 'Encrypting vote...' : 'Cast encrypted vote'}
              </button>
              {voteError && <p className="form-error">{voteError}</p>}
              {voteSuccess && <p className="form-success">{voteSuccess}</p>}
            </div>
          </div>

          <div className="poll-divider" />

          <div className="poll-results">
            {!finalized && endedStatus && (
              <div className="action-row">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={handleFinalize}
                  disabled={isFinalizing}
                >
                  {isFinalizing ? 'Finalizing...' : 'Finalize for public decryption'}
                </button>
                {finalizeError && <p className="form-error">{finalizeError}</p>}
              </div>
            )}

            {finalized && !resultsPublished && (
              <div className="action-row">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={handleDecrypt}
                  disabled={isDecrypting}
                >
                  {isDecrypting ? 'Decrypting...' : 'Decrypt results'}
                </button>
                {decryptionError && <p className="form-error">{decryptionError}</p>}
              </div>
            )}

            {decryptedResults && !resultsPublished && (
              <div className="result-panel">
                <h5>Decrypted results</h5>
                <div className="result-grid">
                  {readableOptions.map((option: string, idx: number) => (
                    <div key={`${pollId}-clear-${idx}`} className="result-row">
                      <span>{option}</span>
                      <strong>{decryptedResults[idx] ?? 0}</strong>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  className="primary-button"
                  onClick={handlePublish}
                  disabled={isPublishing}
                >
                  {isPublishing ? 'Publishing...' : 'Publish results on-chain'}
                </button>
                {publishError && <p className="form-error">{publishError}</p>}
                {publishSuccess && <p className="form-success">{publishSuccess}</p>}
              </div>
            )}

            {resultsPublished && (
              <div className="result-panel">
                <h5>On-chain results</h5>
                <div className="result-grid">
                  {readableOptions.map((option: string, idx: number) => (
                    <div key={`${pollId}-published-${idx}`} className="result-row">
                      <span>{option}</span>
                      <strong>{published[idx] ?? 0}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </article>
  );
}
