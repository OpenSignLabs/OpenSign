const CLASS_NAMES = ['contracts_Users', 'contracts_Document', 'contracts_Template'];
const FIELD_NAME = 'EnableCompletionMail';

exports.up = async Parse => {
  for (const className of CLASS_NAMES) {
    const schema = new Parse.Schema(className);
    const current = await schema.get();
    const existingField = current.fields?.[FIELD_NAME];
    if (existingField) {
      if (existingField.type !== 'Boolean') {
        throw new Error(`${className}.${FIELD_NAME} must be a Boolean field.`);
      }
      continue;
    }

    schema.addBoolean(FIELD_NAME);
    await schema.update();
  }
};

exports.down = async Parse => {
  for (const className of CLASS_NAMES) {
    const schema = new Parse.Schema(className);
    const current = await schema.get();
    if (!current.fields?.[FIELD_NAME]) continue;

    schema.deleteField(FIELD_NAME);
    await schema.update();
  }
};
