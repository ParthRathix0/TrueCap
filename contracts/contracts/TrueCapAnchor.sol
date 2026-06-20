// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { MerkleProof } from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/**
 * @title TrueCapAnchor
 * @notice Anchors Merkle roots of batched content fingerprints on 0G Chain.
 *         The chain only ever stores roots + accounting, never individual
 *         fingerprints. Inclusion is proven via Merkle proofs supplied off-chain.
 *
 *         Leaf scheme matches OpenZeppelin StandardMerkleTree with encoding
 *         ["bytes32","bytes32"] over (contentHash, metadataHash). The contract
 *         derives the leaf itself so callers can never pass an internal node as
 *         a "leaf".
 */
contract TrueCapAnchor {
    struct Batch {
        bytes32 merkleRoot;
        uint64 timestamp; // block.timestamp at anchor
        uint32 leafCount; // captures in this batch
        address submitter; // aggregator that anchored it
        string storageUri; // pointer to the off-chain batch manifest (local:// or 0g://)
    }

    /// @dev batchId => Batch
    mapping(uint256 => Batch) public batches;
    uint256 public nextBatchId;

    /// @dev authorized aggregators (multi-aggregator support later)
    mapping(address => bool) public aggregators;
    address public owner;

    event BatchAnchored(
        uint256 indexed batchId,
        bytes32 indexed merkleRoot,
        uint64 timestamp,
        uint32 leafCount,
        address indexed submitter,
        string storageUri
    );
    event AggregatorUpdated(address indexed aggregator, bool authorized);
    event OwnershipTransferred(address indexed from, address indexed to);

    error NotAuthorized();
    error InvalidRoot();
    error InvalidLeafCount();
    error ZeroAddress();

    modifier onlyAggregator() {
        if (!aggregators[msg.sender]) revert NotAuthorized();
        _;
    }

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotAuthorized();
        _;
    }

    constructor() {
        owner = msg.sender;
        aggregators[msg.sender] = true;
        emit OwnershipTransferred(address(0), msg.sender);
        emit AggregatorUpdated(msg.sender, true);
    }

    /**
     * @notice Anchor a Merkle root representing a batch of captures.
     * @param merkleRoot Root of the batch's OZ StandardMerkleTree.
     * @param leafCount  Number of captures included (accounting only).
     * @param storageUri Pointer to the batch manifest (off-chain leaves).
     * @return batchId   Sequential id of this anchored batch.
     */
    function anchorBatch(bytes32 merkleRoot, uint32 leafCount, string calldata storageUri)
        external
        onlyAggregator
        returns (uint256 batchId)
    {
        if (merkleRoot == bytes32(0)) revert InvalidRoot();
        if (leafCount == 0) revert InvalidLeafCount();

        batchId = nextBatchId++;
        batches[batchId] = Batch({
            merkleRoot: merkleRoot,
            timestamp: uint64(block.timestamp),
            leafCount: leafCount,
            submitter: msg.sender,
            storageUri: storageUri
        });

        emit BatchAnchored(batchId, merkleRoot, uint64(block.timestamp), leafCount, msg.sender, storageUri);
    }

    /**
     * @notice Prove a capture's inclusion in an anchored batch.
     * @param batchId      Batch to verify against.
     * @param contentHash  sha256 of the captured content (bytes32).
     * @param metadataHash sha256 of the canonical metadata (bytes32).
     * @param proof        OZ sorted-pair Merkle proof.
     * @return ok          True if (contentHash, metadataHash) is in the batch.
     * @return ts          Block timestamp at which the batch was anchored.
     */
    function verifyInclusion(uint256 batchId, bytes32 contentHash, bytes32 metadataHash, bytes32[] calldata proof)
        external
        view
        returns (bool ok, uint64 ts)
    {
        Batch memory b = batches[batchId];
        if (b.merkleRoot == bytes32(0)) return (false, 0);
        bytes32 leaf = keccak256(bytes.concat(keccak256(abi.encode(contentHash, metadataHash))));
        ok = MerkleProof.verify(proof, b.merkleRoot, leaf);
        ts = b.timestamp;
    }

    // ---- Admin ----

    function setAggregator(address a, bool authorized) external onlyOwner {
        if (a == address(0)) revert ZeroAddress();
        aggregators[a] = authorized;
        emit AggregatorUpdated(a, authorized);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert ZeroAddress();
        emit OwnershipTransferred(owner, newOwner);
        owner = newOwner;
    }
}
