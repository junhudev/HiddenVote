// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint32, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title HiddenVote
/// @notice Confidential voting with encrypted choices and public decryption after finalization.
contract HiddenVote is ZamaEthereumConfig {
    struct Poll {
        string name;
        uint256 endTime;
        address creator;
        bool finalized;
        bool resultsPublished;
        uint8 optionCount;
        string[] options;
    }

    error InvalidPoll();
    error InvalidOptions();
    error PollEnded();
    error PollNotEnded();
    error PollNotFinalized();
    error AlreadyVoted();
    error PollAlreadyFinalized();
    error ResultsAlreadyPublished();
    error CleartextsLengthMismatch();
    error CleartextsFormatMismatch();

    uint8 public constant MIN_OPTIONS = 2;
    uint8 public constant MAX_OPTIONS = 8;

    uint256 public pollCount;

    mapping(uint256 => Poll) private _polls;
    mapping(uint256 => mapping(uint8 => euint32)) private _encryptedCounts;
    mapping(uint256 => mapping(uint8 => uint32)) private _publishedCounts;
    mapping(uint256 => mapping(address => bool)) private _hasVoted;

    event PollCreated(uint256 indexed pollId, address indexed creator, string name, uint256 endTime, uint8 optionCount);
    event VoteCast(uint256 indexed pollId, address indexed voter);
    event PollFinalized(uint256 indexed pollId);
    event ResultsPublished(uint256 indexed pollId);

    function createPoll(string calldata name, string[] calldata options, uint256 endTime) external returns (uint256 pollId) {
        if (options.length < MIN_OPTIONS || options.length > MAX_OPTIONS) {
            revert InvalidOptions();
        }
        if (endTime <= block.timestamp) {
            revert PollEnded();
        }

        pollId = pollCount;
        pollCount += 1;

        Poll storage poll = _polls[pollId];
        poll.name = name;
        poll.endTime = endTime;
        poll.creator = msg.sender;
        poll.optionCount = uint8(options.length);

        for (uint256 i = 0; i < options.length; i++) {
            if (bytes(options[i]).length == 0) {
                revert InvalidOptions();
            }
            poll.options.push(options[i]);
        }
        for (uint8 i = 0; i < poll.optionCount; i++) {
            _encryptedCounts[pollId][i] = FHE.asEuint32(0);
            FHE.allowThis(_encryptedCounts[pollId][i]);
        }

        emit PollCreated(pollId, msg.sender, name, endTime, poll.optionCount);
    }

    function vote(uint256 pollId, externalEuint8 encryptedChoice, bytes calldata inputProof) external {
        Poll storage poll = _getPoll(pollId);
        if (block.timestamp >= poll.endTime) {
            revert PollEnded();
        }
        if (_hasVoted[pollId][msg.sender]) {
            revert AlreadyVoted();
        }

        euint8 choice = FHE.fromExternal(encryptedChoice, inputProof);
        euint32 one = FHE.asEuint32(1);
        euint32 zero = FHE.asEuint32(0);

        for (uint8 i = 0; i < poll.optionCount; i++) {
            ebool isChoice = FHE.eq(choice, FHE.asEuint8(i));
            euint32 increment = FHE.select(isChoice, one, zero);
            _encryptedCounts[pollId][i] = FHE.add(_encryptedCounts[pollId][i], increment);
            FHE.allowThis(_encryptedCounts[pollId][i]);
        }

        _hasVoted[pollId][msg.sender] = true;

        emit VoteCast(pollId, msg.sender);
    }

    function finalizePoll(uint256 pollId) external {
        Poll storage poll = _getPoll(pollId);
        if (block.timestamp < poll.endTime) {
            revert PollNotEnded();
        }
        if (poll.finalized) {
            revert PollAlreadyFinalized();
        }

        poll.finalized = true;

        for (uint8 i = 0; i < poll.optionCount; i++) {
            FHE.makePubliclyDecryptable(_encryptedCounts[pollId][i]);
            // Allow the finalizer to use user decryption in addition to public decryption.
            FHE.allow(_encryptedCounts[pollId][i], msg.sender);
        }

        emit PollFinalized(pollId);
    }

    function publishResults(uint256 pollId, bytes calldata cleartexts, bytes calldata decryptionProof) external {
        Poll storage poll = _getPoll(pollId);
        if (!poll.finalized) {
            revert PollNotFinalized();
        }
        if (poll.resultsPublished) {
            revert ResultsAlreadyPublished();
        }

        bytes32[] memory handles = new bytes32[](poll.optionCount);
        for (uint8 i = 0; i < poll.optionCount; i++) {
            handles[i] = euint32.unwrap(_encryptedCounts[pollId][i]);
        }

        FHE.checkSignatures(handles, cleartexts, decryptionProof);

        uint32[] memory decoded = _decodeCleartexts(poll.optionCount, cleartexts);
        for (uint8 i = 0; i < poll.optionCount; i++) {
            _publishedCounts[pollId][i] = decoded[i];
        }

        poll.resultsPublished = true;

        emit ResultsPublished(pollId);
    }

    function getPoll(uint256 pollId)
        external
        view
        returns (string memory name, uint256 endTime, address creator, bool finalized, bool resultsPublished, uint8 optionCount)
    {
        Poll storage poll = _getPoll(pollId);
        return (poll.name, poll.endTime, poll.creator, poll.finalized, poll.resultsPublished, poll.optionCount);
    }

    function getPollOptions(uint256 pollId) external view returns (string[] memory) {
        Poll storage poll = _getPoll(pollId);
        string[] memory options = new string[](poll.optionCount);
        for (uint256 i = 0; i < poll.optionCount; i++) {
            options[i] = poll.options[i];
        }
        return options;
    }

    function getEncryptedCounts(uint256 pollId) external view returns (euint32[] memory) {
        Poll storage poll = _getPoll(pollId);
        euint32[] memory counts = new euint32[](poll.optionCount);
        for (uint256 i = 0; i < poll.optionCount; i++) {
            counts[i] = _encryptedCounts[pollId][uint8(i)];
        }
        return counts;
    }

    function getPublishedResults(uint256 pollId) external view returns (uint32[] memory) {
        Poll storage poll = _getPoll(pollId);
        uint32[] memory results = new uint32[](poll.optionCount);
        for (uint256 i = 0; i < poll.optionCount; i++) {
            results[i] = _publishedCounts[pollId][uint8(i)];
        }
        return results;
    }

    function hasVoted(uint256 pollId, address voter) external view returns (bool) {
        _getPoll(pollId);
        return _hasVoted[pollId][voter];
    }

    function isPollEnded(uint256 pollId) external view returns (bool) {
        Poll storage poll = _getPoll(pollId);
        return block.timestamp >= poll.endTime;
    }

    function _decodeCleartexts(uint8 optionCount, bytes calldata cleartexts) internal pure returns (uint32[] memory) {
        uint256 count = optionCount;
        if (count == 0) {
            revert InvalidOptions();
        }

        uint256 tupleLength = 32 * count;
        uint256 arrayLength = 32 * (count + 2);
        uint256 offsetWords = 0;

        if (cleartexts.length == arrayLength) {
            uint256 firstWord = _wordAt(cleartexts, 0);
            uint256 lengthWord = _wordAt(cleartexts, 1);
            if (firstWord != 32 || lengthWord != count) {
                revert CleartextsFormatMismatch();
            }
            offsetWords = 2;
        } else if (cleartexts.length != tupleLength) {
            revert CleartextsLengthMismatch();
        }

        uint32[] memory results = new uint32[](count);
        for (uint256 i = 0; i < count; i++) {
            uint256 word = _wordAt(cleartexts, offsetWords + i);
            results[i] = uint32(word);
        }

        return results;
    }

    function _wordAt(bytes calldata data, uint256 index) private pure returns (uint256 word) {
        assembly {
            word := calldataload(add(data.offset, mul(index, 0x20)))
        }
    }

    function _getPoll(uint256 pollId) private view returns (Poll storage poll) {
        if (pollId >= pollCount) {
            revert InvalidPoll();
        }
        poll = _polls[pollId];
    }
}
