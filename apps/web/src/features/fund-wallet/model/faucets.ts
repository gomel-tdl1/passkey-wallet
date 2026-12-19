// Public Sepolia faucets. Each link was opened on 2026-12-19 and showed its Sepolia ETH faucet. Each
// faucet sets its own rules, so the page says that a faucet may refuse. Add a link here after opening
// it and checking that it is still a faucet.
export const SEPOLIA_FAUCETS = [
  { name: 'Alchemy Sepolia faucet', url: 'https://www.alchemy.com/faucets/ethereum-sepolia' },
  { name: 'Chainlink Sepolia faucet', url: 'https://faucets.chain.link/sepolia' },
  {
    name: 'Google Cloud Sepolia faucet',
    url: 'https://cloud.google.com/application/web3/faucet/ethereum/sepolia',
  },
  { name: 'Proof-of-work Sepolia faucet', url: 'https://sepolia-faucet.pk910.de/' },
] as const
