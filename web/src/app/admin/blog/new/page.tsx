import PostForm from '../PostForm';

export default function NewPostPage() {
  return (
    <div>
      <h1
        style={{
          fontSize: 20,
          fontWeight: 700,
          color: '#0F0E0C',
          margin: '0 0 24px',
          fontFamily: 'Inter, system-ui, sans-serif',
        }}
      >
        New post
      </h1>
      <PostForm />
    </div>
  );
}
