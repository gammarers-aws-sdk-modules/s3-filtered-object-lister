import { ProjenTypeScriptProject } from '@gammarers/projen-projects';
const project = new ProjenTypeScriptProject({
  name: 's3-filtered-object-lister',
  repositoryUrl: 'https://github.com/gammarers-aws-sdk-modules/s3-filtered-object-lister.git',
  projenrcTs: true,
  devDeps: [
    '@gammarers/projen-projects@^0.8.2',
  ],
});
project.synth();