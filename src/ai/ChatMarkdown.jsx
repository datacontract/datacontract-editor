import ReactMarkdown from 'react-markdown';

// A browser loads an image as soon as it shows up. Text in a contract could make the model
// write an image address that carries the contract's content, so an image is only a link here.
const ImageLink = ({ src, alt }) => (
  <a href={src} target="_blank" rel="noopener noreferrer">{alt || src}</a>
);

const ChatMarkdown = ({ children }) => (
  <ReactMarkdown components={{ img: ImageLink }}>{children}</ReactMarkdown>
);

export default ChatMarkdown;
