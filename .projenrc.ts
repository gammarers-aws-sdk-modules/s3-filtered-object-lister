import { ProjenTypeScriptProject } from '@gammarers/projen-projects';
const project = new ProjenTypeScriptProject({
  name: 's3-filtered-object-lister',
  description: 'Lists S3 objects under a prefix and returns only the ones a caller-supplied function keeps.',
  repositoryUrl: 'https://github.com/gammarers-aws-sdk-modules/s3-filtered-object-lister.git',
  releaseToNpm: true,
  npmTrustedPublishing: true,
  deps: [
    '@aws-sdk/client-s3@^3.1179.0',
  ],
  devDeps: [
    '@gammarers/projen-projects@^0.8.2',
    'aws-sdk-client-mock@^4.1.0',
    'aws-sdk-client-mock-jest@^4.1.0',
  ],
});
project.synth();